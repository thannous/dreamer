// Direct runs and atlas:tools:test use this single entry point.
// CI gives both files to node --test for independent processes.
import './atlas-pack-cases.mjs';
import './atlas-workflow-cases.mjs';
