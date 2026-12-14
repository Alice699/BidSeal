#!/usr/bin/env python3
"""Check published BidSeal v2 round state without signing or broadcasting."""
import argparse
import json
import subprocess
from pathlib import Path


def parse_round(account, expected, program):
    if account.get("owner") != program or account.get("pubkey") != expected["address"]:
        raise ValueError("Unexpected round address or owner")
    if account.get("isDeleted"):
        raise ValueError("Round account has been deleted")
    data = bytes.fromhex(account.get("dataHex", ""))
    if len(data) != 164 or data[0] != 2:
        raise ValueError("Unsupported round account layout")
    first, second, commit_end, reveal_end = [
        int.from_bytes(data[offset : offset + 8], "little")
        for offset in range(132, 164, 8)
    ]
    round_state = {
        "address": account["pubkey"],
        "commits": data[1],
        "reveals": data[2],
        "outcome": data[3],
        "amounts": [first, second],
        "commit_end_slot": commit_end,
        "reveal_end_slot": reveal_end,
    }
    for key, value in round_state.items():
        if expected[key] != value:
            raise ValueError(f"{account['pubkey']}: unexpected {key}")
    return round_state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default="thru", help="path to the Thru CLI")
    parser.add_argument("--rpc", default="https://rpc.betanet.thru.org")
    args = parser.parse_args()
    evidence = Path(__file__).resolve().parents[1] / "evidence" / "betanet-v2.json"
    run = json.loads(evidence.read_text(encoding="utf-8"))
    for expected in run["rounds"]:
        command = [
            args.cli, "--url", args.rpc, "--json", "getaccountinfo",
            "--data-len", "164", expected["address"],
        ]
        result = subprocess.run(command, text=True, capture_output=True, timeout=35)
        if result.returncode != 0:
            parser.exit(1, f"Cannot read round {expected['address']}: {result.stderr.strip()}\n")
        payload = json.loads(result.stdout)
        print(json.dumps(parse_round(payload["account_info"], expected, run["program"])))


if __name__ == "__main__":
    main()
