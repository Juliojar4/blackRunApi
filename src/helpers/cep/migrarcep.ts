// para rodar execute npx tsx migrar.ts

import mysql from 'mysql2/promise';
import fs from 'fs/promises';
import cliProgress from 'cli-progress';

// Função utilitária para extrair dados dos INSERTs
function parseInsertValues(sql: string, tableName: string): any[] {
  const regex = new RegExp(`INSERT INTO ${tableName} \\([^)]*\\) VALUES\\s*([\\s\\S]*?);`, 'gi');
  const matches = [...sql.matchAll(regex)];

  const values: any[] = [];

  for (const match of matches) {
    const valuesString = match[1];
    const rows = valuesString.split(/\),\s*\(/).map((row, i, arr) => {
      if (i === 0) row = row.replace(/^\(/, '');
      if (i === arr.length - 1) row = row.replace(/\)$/, '');
      return row;
    });

    for (const row of rows) {
      const fields = row.split(/,(?=(?:[^']*'[^']*')*[^']*$)/).map(val => {
        const trimmed = (val as string).trim();
        if (trimmed === 'NULL') return null;
        if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
          return trimmed.slice(1, -1).replace(/\\'/g, "'");
        }
        return isNaN(Number(trimmed)) ? trimmed : Number(trimmed);
      });
      values.push(fields);
    }
  }

  return values;
}

async function migrarCeps() {
  const db = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: '',
    database: 'blackrun',
  });

  console.log('📂 Lendo arquivos SQL...');
  const [cidadeSQL, logradouroSQL] = await Promise.all([
    fs.readFile('./cidade.sql', 'utf8'),
    fs.readFile('./logradouro.sql', 'utf8')
  ]);

  const cidadesRaw = parseInsertValues(cidadeSQL, 'cidade');
  const logradourosRaw = parseInsertValues(logradouroSQL, 'logradouro');

  // Mapear cidades por id_cidade
  const cidadesMap = new Map<number, any>();
  for (const row of cidadesRaw) {
    const [id_cidade, descricao, uf, codigo_ibge, ddd] = row;
    cidadesMap.set(id_cidade, { descricao, uf });
  }

  console.log(`🔍 ${logradourosRaw.length} logradouros encontrados.`);

  const progressBar = new cliProgress.SingleBar({}, cliProgress.Presets.shades_classic);
  progressBar.start(logradourosRaw.length, 0);

  let inseridos = 0;

  for (const row of logradourosRaw) {
    const [cep, , tipo, descricao, id_cidade, uf, , , , , bairro] = row;

    if (!cep || !descricao || !id_cidade) {
      progressBar.increment();
      continue;
    }

    const cidade = cidadesMap.get(id_cidade);
    if (!cidade) {
      progressBar.increment();
      continue;
    }

    const cepNumerico = cep.replace(/\D/g, '');

    // Remove número no final da descrição da rua (ex: "Rua ABC 123 A" vira "Rua ABC")
    const descricaoSemNumero = descricao.replace(/\s+\d+.*$/, '').trim();

    let logradouro = `${tipo || ''} ${descricaoSemNumero}`.trim();

    // Remove vírgula (,) e espaços no final, se existir
    logradouro = logradouro.replace(/[, ]+$/, '');

    const localidade = cidade.descricao;

    try {
      await db.query(`
        INSERT IGNORE INTO ceps (cep, logradouro, bairro, localidade, uf)
        VALUES (?, ?, ?, ?, ?)
      `, [
        cepNumerico,
        logradouro,
        bairro || null,
        localidade,
        uf,
      ]);
      inseridos++;
    } catch (err: unknown) {
      if (err instanceof Error) {
        console.error(`❌ Erro ao inserir CEP ${cep}:`, err.message);
      } else {
        console.error(`❌ Erro desconhecido ao inserir CEP ${cep}:`, err);
      }
    }

    progressBar.increment();
  }

  progressBar.stop();
  console.log(`✅ Migração concluída. Total inseridos: ${inseridos}`);

  await db.end();
}

migrarCeps().catch(err => {
  console.error('❗ Erro na migração:', err);
});
