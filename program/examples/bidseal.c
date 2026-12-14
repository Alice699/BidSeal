/* BidSeal v2: slot-based commit/reveal phases with permissionless finalization. */
#include <stddef.h>
#include <string.h>
#include <thru-sdk/c/tn_sdk.h>
#include <thru-sdk/c/tn_sdk_syscall.h>
#include <thru-sdk/c/tn_sdk_sha256.h>
#include "bidseal_policy.h"

enum { INIT=0, COMMIT=1, REVEAL=2, SETTLE=3 };
enum { BAD_INPUT=0x4201, BAD_STATE=0x4202, BAD_AUTH=0x4203, BAD_PHASE=0x4204,
       DUPLICATE=0x4205, HASH_MISMATCH=0x4206, WRITE_FAILED=0x4207 };
typedef struct {
    uchar version, commits, reveals, outcome;
    uchar bidders[2][32];
    uchar hashes[2][32];
    uchar amounts[2][8];
    uchar commit_end[8], reveal_end[8];
} bidseal_state_t;
_Static_assert(sizeof(bidseal_state_t)==164, "wire layout");

static ulong read_le(uchar const *p, uint n) {
    ulong x=0UL;
    for (uint i=0U;i<n;i++) x |= (ulong)p[i] << (i*8U);
    return x;
}

static void need(int ok, ulong code) { if (!ok) tsdk_revert(code); }

TSDK_ENTRYPOINT_FN void start(void) {
    tsdk_txn_t const *tx=tsdk_get_txn();
    uchar const *d=tsdk_txn_get_instr_data(tx);
    ulong n=tsdk_txn_get_instr_data_sz(tx);
    need(n>=3UL,BAD_INPUT);
    uchar op=d[0];
    ushort idx=(ushort)read_le(d+1,2U);
    need(idx==2U && tsdk_is_account_idx_valid(idx),BAD_INPUT);
    tsdk_block_ctx_t const *block=tsdk_get_current_block_ctx();
    need(block!=NULL,BAD_STATE);
    ulong slot=block->slot;
    tn_pubkey_t const *keys=tsdk_txn_get_acct_addrs(tx);
    uchar const *payer=(uchar const *)&keys[0];
    if (op==INIT) {
        /* Header, seed, proof length, two bidders, two LE u64 slots, then proof. */
        need(n>119UL && n==119UL+read_le(d+35,4U),BAD_INPUT);
        need(bidseal_valid_deadlines(slot,read_le(d+103,8U),read_le(d+111,8U)),BAD_PHASE);
        need(!memcmp(payer,d+39,32UL) && memcmp(d+39,d+71,32UL),BAD_AUTH);
        need(tsys_account_create(idx,d+3,d+119,read_le(d+35,4U))==TSDK_SUCCESS,WRITE_FAILED);
        need(tsys_set_account_data_writable(idx)==TSDK_SUCCESS,WRITE_FAILED);
        need(tsys_account_resize(idx,sizeof(bidseal_state_t))==TSDK_SUCCESS,WRITE_FAILED);
        bidseal_state_t *s=tsdk_get_account_data_ptr(idx);
        need(s!=NULL,WRITE_FAILED);
        memset(s,0,sizeof(*s)); s->version=2U;
        memcpy(s->bidders,d+39,64UL);
        memcpy(s->commit_end,d+103,8UL);
        memcpy(s->reveal_end,d+111,8UL);
        tsdk_return(TSDK_SUCCESS);
    }
    bidseal_state_t *s=tsdk_get_account_data_ptr(idx);
    tsdk_account_meta_t const *m=tsdk_get_account_meta(idx);
    need(s!=NULL && m!=NULL && tsdk_is_account_owned_by_current_program(idx)
        && m->data_sz==sizeof(*s) && s->version==2U,BAD_STATE);
    ulong commit_end=read_le(s->commit_end,8U);
    ulong reveal_end=read_le(s->reveal_end,8U);
    need(s->outcome==BIDSEAL_OPEN,BAD_PHASE);
    if (op==SETTLE) {
        need(n==3UL,BAD_INPUT);
        enum bidseal_outcome outcome=bidseal_outcome(slot,reveal_end,s->commits,s->reveals,
                                                    read_le(s->amounts[0],8U),read_le(s->amounts[1],8U));
        need(outcome!=BIDSEAL_OPEN,BAD_PHASE);
        need(tsys_set_account_data_writable(idx)==TSDK_SUCCESS,WRITE_FAILED);
        s->outcome=(uchar)outcome;
        tsdk_return(TSDK_SUCCESS);
    }
    int bidder= !memcmp(payer,s->bidders[0],32UL) ? 0 : (!memcmp(payer,s->bidders[1],32UL) ? 1 : -1);
    need(bidder>=0,BAD_AUTH);
    uint which=(uint)bidder;
    uchar bit=(uchar)(1U<<which);
    if (op==COMMIT) {
        need(n==35UL,BAD_INPUT);
        need(bidseal_can_commit(slot,commit_end),BAD_PHASE);
        need(!(s->commits&bit),DUPLICATE);
        need(tsys_set_account_data_writable(idx)==TSDK_SUCCESS,WRITE_FAILED);
        memcpy(s->hashes[which],d+3,32UL);
        s->commits=(uchar)(s->commits|bit);
        tsdk_return(TSDK_SUCCESS);
    }
    if (op==REVEAL) {
        need(n==43UL && read_le(d+3,8U)>0UL,BAD_INPUT);
        need(bidseal_can_reveal(slot,commit_end,reveal_end,s->commits),BAD_PHASE);
        need(!(s->reveals&bit),DUPLICATE);
        uchar preimage[108],hash[32];
        memcpy(preimage,"BSL2",4UL);
        memcpy(preimage+4,&keys[idx],32UL);
        memcpy(preimage+36,payer,32UL);
        memcpy(preimage+68,d+3,40UL);
        tsdk_sha256_hash(preimage,sizeof(preimage),hash);
        need(!memcmp(hash,s->hashes[which],32UL),HASH_MISMATCH);
        need(tsys_set_account_data_writable(idx)==TSDK_SUCCESS,WRITE_FAILED);
        memcpy(s->amounts[which],d+3,8UL);
        s->reveals=(uchar)(s->reveals|bit);
        tsdk_return(TSDK_SUCCESS);
    }
    tsdk_revert(BAD_INPUT);
}
