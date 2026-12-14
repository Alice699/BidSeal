#include <assert.h>
#include "bidseal_policy.h"

int main(void)
{
    assert(!bidseal_valid_deadlines(10, 10, 20));
    assert(!bidseal_valid_deadlines(10, 20, 20));
    assert(!bidseal_valid_deadlines(10, 30, 20));
    assert(bidseal_valid_deadlines(10, 20, 30));

    assert(bidseal_can_commit(19, 20));
    assert(!bidseal_can_commit(20, 20));
    assert(!bidseal_can_reveal(19, 20, 30, 3));
    assert(bidseal_can_reveal(20, 20, 30, 3));
    assert(bidseal_can_reveal(29, 20, 30, 3));
    assert(!bidseal_can_reveal(30, 20, 30, 3));
    assert(!bidseal_can_reveal(20, 20, 30, 1));

    assert(bidseal_outcome(29, 30, 3, 1, 37, 0) == BIDSEAL_OPEN);
    assert(bidseal_outcome(30, 30, 3, 1, 37, 0) == BIDSEAL_A_WINS);
    assert(bidseal_outcome(30, 30, 3, 2, 0, 59) == BIDSEAL_B_WINS);
    assert(bidseal_outcome(30, 30, 1, 0, 0, 0) == BIDSEAL_CANCELLED);
    assert(bidseal_outcome(30, 30, 3, 0, 0, 0) == BIDSEAL_CANCELLED);
    assert(bidseal_outcome(29, 30, 3, 3, 37, 59) == BIDSEAL_B_WINS);
    assert(bidseal_outcome(29, 30, 3, 3, 37, 37) == BIDSEAL_A_WINS);
}
