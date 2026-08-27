// Shared dbReady promise — set by the entry point (index.ts or vercel.ts),
// read by auth.ts to gate login until the DB is initialized.
let _resolve: () => void;
let _reject: (e: unknown) => void;

export let dbReady: Promise<void> = new Promise<void>((res, rej) => {
  _resolve = res;
  _reject = rej;
});

export function setDbReady(p: Promise<void>) {
  dbReady = p;
  p.then(_resolve, _reject);
}
