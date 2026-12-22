// Container entry: the Web SDK extension's queue stub first (so rules can call alloy before it has parsed), then the
// pinned Alloy bundle (the same bytes every other arm runs), then Core, the data elements and the rules. A published
// Launch library inlines the extension modules and the Web SDK exactly like this, in one file.
import './alloy-queue.js';
import '../../../plugins/martech/src/alloy.min.js';
import '../../../plugins/martech/src/acdl.min.js';
import { createRuntime } from './runtime.js';
import { dataElements } from './data-elements.js';
import { rules } from './rules.js';

createRuntime({ dataElements, rules, extensions: {} }).start();
