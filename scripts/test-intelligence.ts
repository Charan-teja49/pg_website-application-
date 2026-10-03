import { runIntelligenceTestSuite } from '../src/app/data/intelligence/__tests__/unitTests';

console.log('====================================================');
console.log('      INTELLIGENCE ENGINE UNIT TEST SUITE           ');
console.log('====================================================\n');

const { passed, failed, log } = runIntelligenceTestSuite();

log.forEach((line) => console.log(line));

console.log('\n====================================================');
console.log(`TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
console.log('====================================================');

if (failed > 0) {
  process.exit(1);
}
