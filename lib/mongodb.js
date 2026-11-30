import { MongoClient } from "mongodb";

// Conexión perezosa y cacheada en globalThis.
//
// En Vercel cada invocación serverless puede importar este módulo otra vez. Si
// creáramos un MongoClient por import (o por request) agotaríamos el pool de
// conexiones de Atlas. Cachear el *promise* en globalThis mantiene una única
// conexión por instancia caliente y funciona igual en dev y en producción.
//
// Además no lanzamos en tiempo de import: un `throw` a nivel de módulo rompe el
// build de Next y deja errores opacos. El error se reporta cuando la request
// realmente necesita la base.

const globalForMongo = globalThis;

if (!globalForMongo.__fixeaMongo) {
  globalForMongo.__fixeaMongo = { clientPromise: null };
}

const mongoState = globalForMongo.__fixeaMongo;

const CLIENT_OPTIONS = {
  maxPoolSize: 10,
  minPoolSize: 0,
  maxIdleTimeMS: 60000,
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 8000,
  socketTimeoutMS: 45000,
  retryWrites: true,
};

export const MONGODB_URI_ERROR =
  "Falta la variable de entorno MONGODB_URI. Configurala en .env.local (desarrollo) y en el dashboard de Vercel (producción).";

export function getMongoDbName() {
  const name = process.env.MONGODB_DB;
  return typeof name === "string" && name.trim() ? name.trim() : "fixea";
}

export function isMongoConfigured() {
  const uri = process.env.MONGODB_URI;
  return Boolean(typeof uri === "string" && uri.trim());
}

function createClientPromise() {
  if (!isMongoConfigured()) {
    throw new Error(MONGODB_URI_ERROR);
  }

  const client = new MongoClient(process.env.MONGODB_URI.trim(), CLIENT_OPTIONS);

  return client.connect().catch((error) => {
    // Si la conexión falla, liberamos la caché para permitir un reintento en
    // la próxima request en vez de arrastrar un promise rechazado para siempre.
    mongoState.clientPromise = null;
    throw error;
  });
}

function getClientPromise() {
  if (!mongoState.clientPromise) {
    mongoState.clientPromise = createClientPromise();
  }

  return mongoState.clientPromise;
}

// Thenable: los consumidores siguen haciendo `await clientPromise` sin cambios.
const clientPromise = {
  then(onFulfilled, onRejected) {
    try {
      return getClientPromise().then(onFulfilled, onRejected);
    } catch (error) {
      return Promise.reject(error).then(onFulfilled, onRejected);
    }
  },
  catch(onRejected) {
    try {
      return getClientPromise().catch(onRejected);
    } catch (error) {
      return Promise.reject(error).catch(onRejected);
    }
  },
  finally(onFinally) {
    try {
      return getClientPromise().finally(onFinally);
    } catch (error) {
      return Promise.reject(error).finally(onFinally);
    }
  },
};

export default clientPromise;
