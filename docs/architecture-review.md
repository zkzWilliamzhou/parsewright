# Architecture review pass

Date: 2026-11-29
Status: completed after functional freeze; no behavior was changed.

A visual portfolio report was generated at `/private/var/folders/62/lq64tx1173zbb5wlrbwfbqs80000gn/T/opencode/architecture-review-20261129.html` and opened locally. It uses the codebase-design vocabulary: module, interface, depth, seam, adapter, leverage, locality, and the deletion test.

## Candidate: Large but cohesive engine

- **Strength:** Speculative
- **Problem:** Tokenizer, tree builder, snapshots, and diagnostics share the domain model.
- **Solution:** Do not split until a second parser adapter exists.
- **Deletion test / decision:** YAGNI respected; current interface is the test surface.

## Frozen decision

The eight review rounds passed before this pass. No refactor was applied in the architecture pass, so the recorded review evidence still describes the shipped code.
