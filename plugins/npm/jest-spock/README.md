# jest-spock

Jest matchers, trace recorder, and coverage tracker for [`spock`](https://github.com/leostera/spock) runtime trace conformance (`spock trace`).

## Install

```sh
npm install --save-dev jest-spock spock-cli
# or
bun add --dev jest-spock spock-cli
```

## Setup

Add `jest-spock/setup` to `setupFilesAfterEnv` in `jest.config.js`:

```js
module.exports = {
  setupFilesAfterEnv: ["jest-spock/setup"],
};
```

Or register explicitly with `@jest/globals`:

```ts
import { expect } from "@jest/globals";
import { registerJestSpock } from "jest-spock";

registerJestSpock(expect);
```

## Usage

```ts
import { createTrace, createCoverageTracker } from "jest-spock";

const coverage = createCoverageTracker();

test("warehouse conforms to stock_ledger.spock", async () => {
  const trace = createTrace({ free: 2, held: 0 });
  trace.step("reserve", { free: 1, held: 1 }, []);
  trace.step("cancel", { free: 2, held: 0 }, []);

  await expect(trace).toConformTo("specs/stock_ledger.spock", {
    model: "conserved",
    requireAllActions: true,
    requireAllFields: true,
    maxStutters: 0,
    coverage,
  });
});

afterAll(() => {
  coverage.assertCoverage({ requireAllActions: true, requireAllFields: true });
});
```

## Binary resolution

`jest-spock` resolves the native `spock` executable in order:

1. `options.spockBin`
2. `process.env.SPOCK_BIN`
3. Native binary vendored inside `spock-cli`
4. `spock` on `PATH`
