import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const directory = new URL('../.photo-model/', import.meta.url);
const source = 'https://tfhub.dev/mediapipe/tfjs-model/blazepose_3d/';
const models = [
  [
    'detector/pose-detector.json',
    'detector/1/model.json',
    'e7d678947790ba0578a5851fdb3cf70858a936fe09b9fe83e3d8ca6ce15f3567',
  ],
  [
    'detector/group1-shard1of2.bin',
    'detector/1/group1-shard1of2.bin',
    'c8d4ebfdcc6cb893f8cc6929ce2d2dfadc561e359d159e1aeb49b3f9eb034d98',
  ],
  [
    'detector/group1-shard2of2.bin',
    'detector/1/group1-shard2of2.bin',
    'f2a8eac1426dd73f250d48dee0295de0730a5559dfd713236eef2e44861ef835',
  ],
  [
    'landmark/pose-landmark.json',
    'landmark/lite/2/model.json',
    'a4eeaf73786d33876416586511b86d707c2a8309bf7a8c610724e67d9e0b8de2',
  ],
  [
    'landmark/group1-shard1of1.bin',
    'landmark/lite/2/group1-shard1of1.bin',
    '168a3dfa28aba0b543377670e1af1fec65fad837d033d45472ad946b480e31a4',
  ],
];

await Promise.all(
  models.map(async ([file, remote, expected]) => {
    const destination = new URL(file, directory);
    const verified = (bytes) => bytes && createHash('sha256').update(bytes).digest('hex') === expected;
    const cached = await readFile(destination).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (verified(cached)) return;

    console.log('Preparando ' + file + ' para el probador local…');
    const response = await fetch(source + remote + '?tfjs-format=file', {
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error('No se pudo descargar el modelo. HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!verified(bytes)) throw new Error('El SHA-256 del modelo no coincide. ' + file);

    await mkdir(new URL('.', destination), { recursive: true });
    const temporary = new URL(randomUUID() + '.tmp', destination);
    try {
      await writeFile(temporary, bytes);
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }),
);
