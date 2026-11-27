/** Small IndexedDB wrapper with a localStorage fallback for restricted browsers. */
export class SaveStore {
  private readonly dbName = "claw-evolution";
  private readonly storeName = "save";
  private readonly localKey = "claw-evolution-save";
  private db: IDBDatabase | null = null;
  private useLocalStorage = false;

  async open(): Promise<void> {
    if (this.db) return;
    try {
      if (!("indexedDB" in globalThis)) throw new Error("IndexedDB is not available");
      this.db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(this.dbName, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
        request.onblocked = () => reject(new Error("IndexedDB is blocked"));
      });
    } catch (err) {
      console.warn("[SaveStore] IndexedDB unavailable, falling back to localStorage", err);
      this.useLocalStorage = true;
    }
  }

  async read<T>(): Promise<T | null> {
    try {
      if (this.useLocalStorage || !this.db) {
        const raw = localStorage.getItem(this.localKey);
        return raw ? (JSON.parse(raw) as T) : null;
      }
      return await new Promise<T | null>((resolve, reject) => {
        const tx = this.db!.transaction(this.storeName, "readonly");
        const req = tx.objectStore(this.storeName).get("data");
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn("[SaveStore] read failed", err);
      return null;
    }
  }

  async write<T>(data: T): Promise<void> {
    try {
      if (this.useLocalStorage || !this.db) {
        localStorage.setItem(this.localKey, JSON.stringify(data));
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const tx = this.db!.transaction(this.storeName, "readwrite");
        const req = tx.objectStore(this.storeName).put(data, "data");
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn("[SaveStore] write failed, trying localStorage", err);
      try {
        localStorage.setItem(this.localKey, JSON.stringify(data));
      } catch (inner) {
        console.error("[SaveStore] localStorage write also failed", inner);
      }
    }
  }

  async clear(): Promise<void> {
    try {
      if (this.db && !this.useLocalStorage) {
        await new Promise<void>((resolve, reject) => {
          const tx = this.db!.transaction(this.storeName, "readwrite");
          const req = tx.objectStore(this.storeName).delete("data");
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      }
      localStorage.removeItem(this.localKey);
    } catch (err) {
      console.warn("[SaveStore] clear failed", err);
    }
  }
}
