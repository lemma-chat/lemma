import {
  CryptoDigestAlgorithm,
  digestStringAsync,
  getRandomBytesAsync,
} from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { RefreshTokenStore } from "@comamessenger/core";

const refreshTokenKey = "coma.refresh_token";
const retryKey = "lemma.refresh_retry";

// AFTER_FIRST_UNLOCK keeps the token readable while the phone is locked, so
// background resume and push handling can refresh the session.
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

// Keep the original token format for upgrades and downgrades. If the OS kills
// us between the server commit and the Keychain write, reuse this same nonce.
async function prepareNonce(token: string): Promise<string> {
  const fingerprint = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    token,
  );
  const saved = await SecureStore.getItemAsync(retryKey, options);
  const [previous, nonce] = saved?.split(":") ?? [];
  if (previous === fingerprint && nonce && /^[0-9a-f]{64}$/.test(nonce))
    return nonce;
  const bytes = await getRandomBytesAsync(32);
  const next = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  await SecureStore.setItemAsync(retryKey, fingerprint + ":" + next, options);
  return next;
}

let preparing: Promise<string> | undefined;
export const refreshTokenStore: RefreshTokenStore = {
  load: () => SecureStore.getItemAsync(refreshTokenKey, options),
  async nonce(token) {
    // Two API clients mounting together must not generate different nonces.
    while (preparing) await preparing;
    preparing = prepareNonce(token);
    try {
      return await preparing;
    } finally {
      preparing = undefined;
    }
  },
  async save(token) {
    if (token) await SecureStore.setItemAsync(refreshTokenKey, token, options);
    else {
      await SecureStore.deleteItemAsync(refreshTokenKey, options);
      await SecureStore.deleteItemAsync(retryKey, options);
    }
  },
};
