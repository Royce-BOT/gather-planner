/** A lost request must not leave the account indefinitely checking access. */
export async function withTimeout(operation, label, timeoutMs = 15000) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              Object.assign(
                new Error(
                  `${label} timed out. Check your connection and retry. Your saved plans have not been changed.`,
                ),
                { code: 'GATHER_REQUEST_TIMEOUT' },
              ),
            ),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export const privacyUpgradeNotice =
  'Your admin/editor workspace is available. The contact-privacy database update is still needed to protect contact numbers and enable viewer access in this version.';
