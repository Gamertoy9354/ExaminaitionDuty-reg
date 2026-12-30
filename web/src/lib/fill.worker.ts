import { autofill } from '../../../core/solver.ts';
self.onmessage = (e: MessageEvent) => {
  const { data, examId, options } = e.data;
  const r = autofill(data, examId, { ...options, seed: Date.now() % 100000, onProgress: (p) => self.postMessage({ p }) });
  self.postMessage({ r });
};
