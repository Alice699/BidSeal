#!/usr/bin/env python3
"""Read and verify BidSeal's public auction state; never sign or submit."""
import argparse
import json
import subprocess
from pathlib import Path

EVIDENCE = Path(__file__).resolve().parents[1] / "evidence" / "betanet.json"


def check(account, expected):
    if account.get("owner") != expected["program"]:
        raise ValueError("Round account is not owned by BidSeal")
    if account.get("pubkey") != expected["state"] or account.get("isDeleted"):
        raise ValueError("Unexpected or deleted auction account")
    data = bytes.fromhex(account.get("dataHex", ""))
    if len(data) != 148 or data[:3] != bytes((1, 3, 3)):
        raise ValueError("Round has not reached the expected fully revealed state")
    bids = [int.from_bytes(data[i : i + 8], "little") for i in (132, 140)]
    winning_bidder = 1 if bids[0] >= bids[1] else 2
    if data[3] != winning_bidder or bids != list(map(int, expected["bids"])):
        raise ValueError("On-chain auction result does not match the recorded round")
    return {"network": "Thru Betanet", "round": account["pubkey"], "bids": bids,
            "winning_bidder": "A" if winning_bidder == 1 else "B",
            "winning_bid": bids[winning_bidder - 1]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default="thru", help="path to the Thru CLI")
    parser.add_argument("--rpc", default="https://rpc.betanet.thru.org")
    args = parser.parse_args()
    expected = json.loads(EVIDENCE.read_text(encoding="utf-8"))["result"]
    result = subprocess.run(
        [args.cli, "--url", args.rpc, "--json", "getaccountinfo",
         "--data-len", "148", expected["state"]],
        capture_output=True, text=True, timeout=35, check=True,
    )
    print(json.dumps(check(json.loads(result.stdout)["account_info"], expected), indent=2))


if __name__ == "__main__":
    main()
