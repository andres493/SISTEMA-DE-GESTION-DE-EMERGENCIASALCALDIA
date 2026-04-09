// Modulo de persistencia local con IndexedDB.
// Agrega una base de datos para emergencias sin romper el sistema existente.
class DataPersistence {
  constructor() {
    this.DB_NAME = 'bomberosSistemaDB';
    this.DB_VERSION = 3;
    this.STORE_NAME = 'emergencias';
    this.BACKUP_STORE = 'emergenciasBackup';
    this.db = null;
    this.initialized = false;
  }

  async init() {
    if (this.initialized) {
      return;
    }

    try {
      this.db = await this.openDatabase();
      this.initialized = true;
      await this.requestPersistentStorage();
      await this.migrateFromLocalStorage();
      await this.verifyDataIntegrity();
      console.log('Sistema de persistencia inicializado');
    } catch (error) {
      console.error('Error al inicializar persistencia:', error);
    }
  }

  async openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);

      request.onupgradeneeded = event => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          const store = db.createObjectStore(this.STORE_NAME, { keyPath: 'id' });
          store.createIndex('fecha', 'fecha', { unique: false });
          store.createIndex('municipio', 'municipio', { unique: false });
          store.createIndex('tipoIncidente', 'tipoIncidente', { unique: false });
          store.createIndex('ownerKey', 'ownerKey', { unique: false });
        } else {
          const store = request.transaction.objectStore(this.STORE_NAME);
          if (!store.indexNames.contains('tipoIncidente')) {
            store.createIndex('tipoIncidente', 'tipoIncidente', { unique: false });
          }
          if (!store.indexNames.contains('ownerKey')) {
            store.createIndex('ownerKey', 'ownerKey', { unique: false });
          }
        }

        if (!db.objectStoreNames.contains(this.BACKUP_STORE)) {
          db.createObjectStore(this.BACKUP_STORE, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async saveData(data) {
    if (!this.initialized) {
      await this.init();
    }

    const normalized = this.normalizeEmergency(data);
    await this.saveToStore(this.STORE_NAME, normalized);
    await this.saveToStore(this.BACKUP_STORE, {
      ...normalized,
      backupDate: new Date().toISOString()
    });
    this.saveToLocalStorage(normalized);
    return normalized.id;
  }

  async saveToStore(storeName, data) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put(data);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  saveToLocalStorage(data) {
    try {
      const stored = JSON.parse(localStorage.getItem('bomberosEmergenciasBackup') || '[]');
      const safeStored = Array.isArray(stored) ? stored : [];
      const index = safeStored.findIndex(item => item.id === data.id);

      if (index >= 0) {
        safeStored[index] = data;
      } else {
        safeStored.push(data);
      }

      localStorage.setItem('bomberosEmergenciasBackup', JSON.stringify(safeStored));
    } catch (error) {
      console.warn('No se pudo guardar el backup local:', error);
    }
  }

  async requestPersistentStorage() {
    try {
      if (navigator.storage?.persist) {
        return await navigator.storage.persist();
      }
    } catch (error) {
      console.warn('No se pudo activar almacenamiento persistente:', error);
    }

    return false;
  }

  async verifyDataIntegrity() {
    try {
      const mainData = await this.getAllData(this.STORE_NAME);
      const backupData = await this.getAllData(this.BACKUP_STORE);
      console.log(`Integridad IndexedDB: principal=${mainData.length}, backup=${backupData.length}`);
      return true;
    } catch (error) {
      console.error('Error verificando integridad:', error);
      return false;
    }
  }

  async getAllData(storeName) {
    if (!this.initialized) {
      await this.init();
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllEmergencies() {
    return this.getAllData(this.STORE_NAME);
  }

  async getEmergenciesByOwner(ownerKey) {
    if (!this.initialized) {
      await this.init();
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(this.STORE_NAME, 'readonly');
      const store = transaction.objectStore(this.STORE_NAME);
      const index = store.index('ownerKey');
      const request = index.getAll(ownerKey);

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async replaceEmergenciesByOwner(ownerKey, emergencies) {
    if (!this.initialized) {
      await this.init();
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([this.STORE_NAME, this.BACKUP_STORE], 'readwrite');
      const mainStore = transaction.objectStore(this.STORE_NAME);
      const backupStore = transaction.objectStore(this.BACKUP_STORE);
      const index = mainStore.index('ownerKey');
      const getRequest = index.getAll(ownerKey);

      getRequest.onsuccess = () => {
        const existing = getRequest.result || [];
        existing.forEach(item => {
          mainStore.delete(item.id);
        });

        emergencies.forEach(item => {
          const normalized = this.normalizeEmergency({ ...item, ownerKey });
          mainStore.put(normalized);
          backupStore.put({
            ...normalized,
            backupDate: new Date().toISOString()
          });
        });
      };

      getRequest.onerror = () => reject(getRequest.error);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async deleteData(storeName, id) {
    if (!this.initialized) {
      await this.init();
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async clearAllData() {
    await this.clearStore(this.STORE_NAME);
    await this.clearStore(this.BACKUP_STORE);
    localStorage.removeItem('bomberosEmergenciasBackup');
  }

  async clearStore(storeName) {
    if (!this.initialized) {
      await this.init();
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  normalizeEmergency(data) {
    const normalized = { ...data };

    if (!normalized.id) {
      normalized.id = Date.now() + Math.floor(Math.random() * 1000);
    }

    if (!normalized.ownerKey) {
      normalized.ownerKey = this.buildOwnerKey(normalized);
    }

    return normalized;
  }

  buildOwnerKey(data) {
    const cuerpo = String(data?.cuerpo || '').trim().toUpperCase();
    const username = String(data?.usuario || data?.username || '').trim().toLowerCase();
    return `bomberos_emergencias|${cuerpo}|${username}`;
  }

  async migrateFromLocalStorage() {
    try {
      const emergencyKeys = Object.keys(localStorage).filter(key => key.startsWith('bomberos_emergencias|'));

      for (const key of emergencyKeys) {
        const current = await this.getEmergenciesByOwner(key);
        if (current.length > 0) {
          continue;
        }

        const raw = localStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed) || parsed.length === 0) {
          continue;
        }

        await this.replaceEmergenciesByOwner(
          key,
          parsed.map(item => ({ ...item, ownerKey: item.ownerKey || key }))
        );
      }
    } catch (error) {
      console.warn('No se pudo migrar la informacion previa a IndexedDB:', error);
    }
  }
}

const dataPersistence = new DataPersistence();
window.dataPersistence = dataPersistence;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => dataPersistence.init());
} else {
  dataPersistence.init();
}
