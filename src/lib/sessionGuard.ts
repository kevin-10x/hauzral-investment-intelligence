// Prevent an earlier asynchronous sign-in/verification from publishing data after
// a later identity change, logout, token refresh, or component unmount.
export function sessionGuard() {
  let generation = 0, closed = false;
  return {
    begin: () => ++generation,
    current: (g: number) => !closed && g === generation,
    close: () => { closed = true; generation++; },
  };
}
