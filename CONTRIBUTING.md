# Contributing

Run npm ci, npm run lint, npm run typecheck, npm test, npm run test:integration, npm run test:package and npm pack --dry-run. Run npm run build and commit dist alongside source changes for GitHub consumers. Use node examples/demo.cjs for a quick check.

## Profile contribution template

Include model, receiver, interface, firmware, communication settings, manual reference, test date and limitations. Add anonymized fixtures, expected readings and rejected records under tests/fixtures/<profile-id>. Mark evidence as fixture-only, capture-tested or hardware-tested. Never include confidential data or proprietary manuals.
