#!/usr/bin/env node

/**
 * Scaffold de Libs Standalone V-JP (Artigos I, II e III)
 * Uso: node scaffold-library.js <nome-da-lib> [diretorio-destino]
 */

const fs = require('fs');
const path = require('path');

const libName = process.argv[2];
const targetParent = process.argv[3] || process.cwd();

if (!libName) {
  console.error('[ERRO] Informe o nome da biblioteca: node scaffold-library.js <nome-da-lib>');
  process.exit(1);
}

const libDir = path.resolve(targetParent, libName);

if (fs.existsSync(libDir)) {
  console.error(`[ERRO] O diretório "${libDir}" já existe.`);
  process.exit(1);
}

console.log(`\nCriando biblioteca V-JP: ${libName} em ${libDir}...`);

// Criar pastas
fs.mkdirSync(path.join(libDir, 'src'), { recursive: true });
fs.mkdirSync(path.join(libDir, 'tests'), { recursive: true });

// 1. package.json
const pkgJson = {
  name: libName,
  version: "1.0.0",
  description: `Biblioteca ${libName} no padrão V-JP Library-First`,
  main: "dist/index.js",
  types: "dist/index.d.ts",
  bin: {
    [libName]: "dist/cli.js"
  },
  scripts: {
    "build": "tsc",
    "test": "jest",
    "test:coverage": "jest --coverage",
    "lint": "eslint src/ tests/ --ext .ts"
  },
  keywords: ["vjp", "library-first", "cli"],
  license: "UNLICENSED"
};
fs.writeFileSync(path.join(libDir, 'package.json'), JSON.stringify(pkgJson, null, 2));

// 2. src/index.ts
const indexTs = `/**
 * Ponto de entrada programático da biblioteca ${libName}.
 */
export * from './core';
export * from './errors';
`;
fs.writeFileSync(path.join(libDir, 'src', 'index.ts'), indexTs);

// 3. src/core.ts
const coreTs = `import { DomainValidationError } from './errors';

export interface ProcessInput {
  id: string;
  valor: number;
}

export interface ProcessOutput {
  id: string;
  resultado: number;
  processadoEm: string;
}

export function processCore(input: ProcessInput): ProcessOutput {
  if (!input || !input.id) {
    throw new DomainValidationError('ID é obrigatório para processamento.');
  }
  if (typeof input.valor !== 'number' || isNaN(input.valor)) {
    throw new DomainValidationError('Valor numérico válido é obrigatório.');
  }

  return {
    id: input.id,
    resultado: input.valor * 2,
    processadoEm: new Date().toISOString()
  };
}
`;
fs.writeFileSync(path.join(libDir, 'src', 'core.ts'), coreTs);

// 4. src/errors.ts
const errorsTs = `export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}
`;
fs.writeFileSync(path.join(libDir, 'src', 'errors.ts'), errorsTs);

// 5. src/cli.ts (Artigo II)
const cliTs = `#!/usr/bin/env node
import { processCore } from './core';

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('readable', () => {
      let chunk;
      while ((chunk = process.stdin.read()) !== null) {
        data += chunk;
      }
    });
    process.stdin.on('end', () => resolve(data));
    if (process.stdin.isTTY) resolve('');
  });
}

async function main() {
  try {
    const rawStdin = await readStdin();
    let inputData: any;

    if (rawStdin.trim()) {
      inputData = JSON.parse(rawStdin);
    } else {
      const args = process.argv.slice(2);
      if (args.length === 0) {
        process.stderr.write('Uso: ${libName} <JSON_STRING> ou via stdin: cat data.json | ${libName}\\n');
        process.exit(1);
      }
      inputData = JSON.parse(args[0]);
    }

    const output = processCore(inputData);
    process.stdout.write(JSON.stringify(output, null, 2) + '\\n');
    process.exit(0);
  } catch (err: any) {
    process.stderr.write(\`[ERRO] \${err.message}\\n\`);
    process.exit(1);
  }
}

main();
`;
fs.writeFileSync(path.join(libDir, 'src', 'cli.ts'), cliTs);

// 6. tests/core.test.ts (Artigo III - Test-First)
const testTs = `import { processCore } from '../src/core';
import { DomainValidationError } from '../src/errors';

describe('${libName} - Core Tests', () => {
  it('deve processar com sucesso a entrada válida', () => {
    const res = processCore({ id: 'doc-1', valor: 50 });
    expect(res.id).toBe('doc-1');
    expect(res.resultado).toBe(100);
    expect(res.processadoEm).toBeDefined();
  });

  it('deve lançar DomainValidationError quando id estiver ausente', () => {
    expect(() => processCore({ id: '', valor: 10 })).toThrow(DomainValidationError);
  });

  it('deve lançar DomainValidationError quando valor for inválido', () => {
    expect(() => processCore({ id: 'doc-1', valor: NaN })).toThrow(DomainValidationError);
  });
});
`;
fs.writeFileSync(path.join(libDir, 'tests', 'core.test.ts'), testTs);

console.log(`✅ Biblioteca "${libName}" criada com sucesso!`);
console.log(`Estrutura:
 - src/index.ts (API pública)
 - src/cli.ts   (Interface CLI - Artigo II)
 - src/core.ts  (Regra pura)
 - src/errors.ts (Tratamento de erros)
 - tests/core.test.ts (TDD estrito - Artigo III)
`);
