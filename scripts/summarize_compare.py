#!/usr/bin/env python3
"""Summarize matched Betanet commit pairs from the JSONL runner output."""
import argparse
import json
from statistics import median


def summarize(entries):
    result = {}
    for arm in ("shared", "independent"):
        pairs = [x for x in entries if x.get("label") == "comparison" and x["arm"] == arm]
        rows = [row for p in pairs for row in p["rows"]]
        good = [
            row for row in rows
            if row.get("vmError") == 0 and str(row.get("userErrorCode")) == "0"
        ]
        included = [
            p for p in pairs if len(p["rows"]) == 2
            and all(r.get("slot") is not None and r.get("vmError") == 0
                    and str(r.get("userErrorCode")) == "0" for r in p["rows"])
        ]
        gaps = [abs(int(p["rows"][0]["slot"]) - int(p["rows"][1]["slot"])) for p in included]
        result[arm] = {
            "pairs": len(pairs),
            "confirmed_successes": len(good),
            "attempts": len(rows),
            "pairs_with_inclusion_slots": len(included),
            "same_slot_pairs": gaps.count(0),
            "slot_gaps": gaps,
            "median_pair_client_ms": median(p["pairMs"] for p in included) if included else None,
            "median_compute_units": median(r["computeUnits"] for r in good) if good else None,
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipts", type=argparse.FileType("r", encoding="utf-8"))
    args = parser.parse_args()
    entries = [json.loads(line) for line in args.receipts if line.strip()]
    print(json.dumps(summarize(entries), indent=2))


if __name__ == "__main__":
    main()
