#ifndef BIDSEAL_POLICY_H
#define BIDSEAL_POLICY_H

#include <stdint.h>

enum bidseal_outcome {
    BIDSEAL_OPEN = 0,
    BIDSEAL_A_WINS = 1,
    BIDSEAL_B_WINS = 2,
    BIDSEAL_CANCELLED = 3
};

static inline int bidseal_valid_deadlines(uint64_t slot, uint64_t commit_end, uint64_t reveal_end)
{
    return slot < commit_end && commit_end < reveal_end;
}

static inline int bidseal_can_commit(uint64_t slot, uint64_t commit_end)
{
    return slot < commit_end;
}

static inline int bidseal_can_reveal(uint64_t slot, uint64_t commit_end,
                                     uint64_t reveal_end, unsigned commits)
{
    return slot >= commit_end && slot < reveal_end && commits == 3;
}

static inline enum bidseal_outcome
bidseal_outcome(uint64_t slot, uint64_t reveal_end, unsigned commits,
                unsigned reveals, uint64_t a, uint64_t b)
{
    if (slot < reveal_end && reveals != 3) return BIDSEAL_OPEN;
    if (commits != 3 || reveals == 0) return BIDSEAL_CANCELLED;
    if (reveals == 1) return BIDSEAL_A_WINS;
    if (reveals == 2) return BIDSEAL_B_WINS;
    return b > a ? BIDSEAL_B_WINS : BIDSEAL_A_WINS;
}

#endif
