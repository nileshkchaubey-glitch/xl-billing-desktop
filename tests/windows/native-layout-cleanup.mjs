/** Preserve the scenario error even if native WebDriver cleanup also fails. */
export async function cleanupAfterScenario(primaryError, steps, onFailure) {
  const failures = [];
  for (const { name, run } of steps) {
    try {
      await run();
    } catch (error) {
      failures.push({ name, error });
      onFailure?.(name, error);
    }
  }
  if (failures.length && !primaryError) {
    throw new AggregateError(
      failures.map(({ error }) => error),
      `Native layout cleanup failed: ${failures.map(({ name }) => name).join(', ')}`,
    );
  }
}
