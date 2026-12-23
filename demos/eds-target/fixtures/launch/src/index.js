/* global __TIER__ */
// Container entry: the Web SDK extension's queue stub first (so rules can call alloy before it has parsed), then the
// pinned Alloy bundle (the same bytes every other arm runs), then Core, the data elements and the rules. A published
// Launch library inlines the extension modules and the Web SDK exactly like this, in one file. `__TIER__` is set per build (S, M or L), and
// the build prepends the tier's generated extension modules (vendor-gen/gen.mjs) to the entry.
import './alloy-queue.js';
import '../../../plugins/martech/src/alloy.min.js';
import '../../../plugins/martech/src/acdl.min.js';
import { createRuntime } from './runtime.js';
import { buildContainer } from './tiers.js';

const { dataElements, rules } = buildContainer(__TIER__);
createRuntime({ dataElements, rules, extensions: {} }).start();
