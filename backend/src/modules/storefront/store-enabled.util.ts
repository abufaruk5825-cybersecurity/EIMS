import { ServiceUnavailableException } from '@nestjs/common';

export interface SettingReaderPrisma {
  setting: {
    findUnique: (args: {
      where: { key: string };
      select: { value: true };
    }) => Promise<{ value: string } | null>;
  };
}

/**
 * Strict fail-closed parser for `onlineStoreEnabled`.
 * Only the exact normalized value "true" enables the Online Store.
 * Missing, empty, malformed, "false", "0", or any other value returns false.
 */
export function isOnlineStoreEnabledValue(rawValue: unknown): boolean {
  if (typeof rawValue !== 'string') return false;
  return rawValue.trim().toLowerCase() === 'true';
}

export async function readOnlineStoreEnabled(
  prisma: SettingReaderPrisma,
): Promise<boolean> {
  try {
    const row = await prisma.setting.findUnique({
      where: { key: 'onlineStoreEnabled' },
      select: { value: true },
    });
    return isOnlineStoreEnabledValue(row?.value);
  } catch {
    return false;
  }
}

export async function assertOnlineStoreEnabled(
  prisma: SettingReaderPrisma,
): Promise<void> {
  const enabled = await readOnlineStoreEnabled(prisma);
  if (!enabled) {
    throw new ServiceUnavailableException(
      'The Online Store is currently disabled and unavailable.',
    );
  }
}
