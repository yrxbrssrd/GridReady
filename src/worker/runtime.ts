import { hkGrid } from '../data/grid';
import { applyTransfers, capacityMap, districtModel, siteHostingCapacity, transferRecommendations } from '../district';
import { applyRecommendations, assessDataCenter, hostingCapacity, simulateDay } from '../engine';
import { evaluationKey, LruCache } from './cache';
import { evaluateScenario } from './evaluate';
import type { EngineCall, Evaluation } from './types';

/** One runtime per worker (or fallback client), with no shared mutable module cache. */
export function createEngineRuntime() {
  const evaluations = new LruCache<Evaluation>();
  return {
    run(call: EngineCall): unknown {
      const { args } = call;
      switch (call.method) {
        case 'evaluate': {
          const input = call.args[0], key = evaluationKey(input);
          let result = evaluations.get(key);
          if (!result) { result = evaluateScenario(input); evaluations.set(key, result); }
          return result;
        }
        case 'simulateDay': return simulateDay(hkGrid, call.args[0]);
        case 'assessDataCenter': return assessDataCenter(hkGrid, ...call.args);
        case 'hostingCapacity': return hostingCapacity(hkGrid, ...call.args);
        case 'applyRecommendations': return applyRecommendations(hkGrid, call.args[0]);
        case 'siteHostingCapacity': return siteHostingCapacity(districtModel, hkGrid, call.args[0], simulateDay(hkGrid, call.args[0]), call.args[1]);
        case 'capacityMap': return capacityMap(districtModel, siteHostingCapacity(districtModel, hkGrid, call.args[0], simulateDay(hkGrid, call.args[0])), call.args[1], call.args[2]);
        case 'transferRecommendations': return transferRecommendations(districtModel, hkGrid, simulateDay(hkGrid, call.args[0]), call.args[1]);
        case 'applyTransfers': return applyTransfers(hkGrid, districtModel, call.args[0]);
        default: throw new Error(`Unknown engine operation: ${String((call as { method: unknown }).method)} (${args.length} arguments)`);
      }
    },
    clear() { evaluations.clear(); },
  };
}
