// 将 Node.js 测试事件写成 JSON 报告，记录测试名称、来源文件和执行状态。

import { writeFileSync } from 'node:fs';

export default async function* reporter(events) {
  const rows = [];
  for await (const { type, data } of events) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const status = data.skip || data.todo ? 'skipped' : type === 'test:pass' ? 'passed' : 'failed';
    rows.push({ name: data.name, file: data.file, status });
    yield status + ' ' + data.name + '\n';
  }
  writeFileSync(process.env.PMCODER_REPORT, JSON.stringify(rows), { flag: 'wx' });
}
