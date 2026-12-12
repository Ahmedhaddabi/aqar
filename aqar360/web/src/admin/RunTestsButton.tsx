"use client";

import { useFormStatus } from "react-dom";

/** Submit button that stays disabled while the test run is going (it takes about a minute). */
export function RunTestsButton() {
  const { pending } = useFormStatus();
  return <button className="a-btn primary" type="submit" disabled={pending}>{pending ? "Running… (about a minute, keep this page open)" : "Run the tests"}</button>;
}
