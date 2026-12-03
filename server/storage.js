import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { del, get, put } from '@vercel/blob';
import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { HttpError } from './security.js';

export function makeStorage(folder = '.data/private-reports') {
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) {
    // The SDK picks up the linked project's OIDC credentials or its read-write token.
    const pathname = (key) => 'reports/' + key;
    return {
      put: (key, data, mime) => put(pathname(key), data, {
        access: 'private', contentType: mime, addRandomSuffix: false,
        allowOverwrite: false, cacheControlMaxAge: 60
      }),
      get: async (key) => {
        const result = await get(pathname(key), { access: 'private' });
        if (!result || result.statusCode !== 200) throw new HttpError(404, 'Report not found.');
        return Buffer.from(await new Response(result.stream).arrayBuffer());
      },
      remove: (key) => del(pathname(key))
    };
  }
  const bucket = process.env.S3_BUCKET;
  if (bucket) {
    const client = new S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true'
    });
    return {
      put: (key, data, mime) => client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: mime })),
      get: async (key) => Buffer.from(await (await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body.transformToByteArray()),
      remove: (key) => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('Private Blob or S3 storage is required in production.');
  return {
    async put(key, data) { await mkdir(folder, { recursive: true, mode: 0o700 }); await writeFile(join(folder,key), data, { flag: 'wx', mode: 0o600 }); },
    get: (key) => readFile(join(folder,key)),
    remove: (key) => unlink(join(folder,key))
  };
}

export function validateFile(file) {
  if (!file) throw new HttpError(400, 'Choose a PDF, PNG or JPEG file.');
  const start = file.buffer.subarray(0, 8).toString('hex');
  if (start.startsWith('255044462d')) return 'application/pdf';
  if (start === '89504e470d0a1a0a') return 'image/png';
  if (start.startsWith('ffd8ff')) return 'image/jpeg';
  throw new HttpError(415, 'Only PDF, PNG and JPEG files are supported.');
}
