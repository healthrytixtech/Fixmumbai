#!/usr/bin/env node
/**
 * Seeds REFERENCE data only: data sources, report categories, parliamentary constituencies,
 * BMC wards, assembly constituencies and their elected representatives.
 *
 * Runs on every container start (see Dockerfile CMD), on staging and production alike, so it is
 * strictly additive: it inserts what is missing and never updates or deletes an existing row.
 * Edits made in a live database are therefore never overwritten.
 *
 * Unlike prisma/seed.ts it creates NO user accounts and NO demo reports.
 *
 * Usage: DATABASE_URL=... node scripts/seed-reference.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data');
const load = (f) => JSON.parse(readFileSync(path.join(DATA, f), 'utf8'));

const DATA_SOURCES = [
  {
    name: 'BMC Official Ward & Office Directory',
    organization: 'Brihanmumbai Municipal Corporation',
    url: 'https://portal.mcgm.gov.in/irj/portal/anonymous/BMC-on-Map-Wards-Offices',
    dataType: 'Administrative Ward Boundaries & Assistant Commissioner Directory',
    retrievedAt: '2026-09-20',
    lastVerified: '2026-09-20',
    version: 'v2026.1',
    notes: 'Official primary source for 24 BMC administrative wards and ward officer details.',
  },
  {
    name: 'BMC Solid Waste Management Portal',
    organization: 'Brihanmumbai Municipal Corporation (SWM)',
    url: 'https://portal.mcgm.gov.in/irj/portal/anonymous/qlceswm',
    dataType: 'Civic Sanitation & Garbage Management Operations',
    retrievedAt: '2026-09-20',
    lastVerified: '2026-09-20',
    version: 'v2026.1',
    notes: 'Primary source for municipal solid waste responsibility procedures.',
  },
  {
    name: 'Chief Electoral Officer Maharashtra',
    organization: 'Government of Maharashtra / ECI',
    url: 'https://ceoelection.maharashtra.gov.in/',
    dataType: 'Assembly Constituencies & Electoral Roll Data',
    retrievedAt: '2026-09-20',
    lastVerified: '2026-09-20',
    version: 'v2024.11',
    notes: 'Official government source for 36 Mumbai Assembly Constituency boundaries and representative records.',
  },
  {
    name: 'Election Commission of India Results',
    organization: 'Election Commission of India',
    url: 'https://results.eci.gov.in/',
    dataType: '2024 Maharashtra Legislative Assembly Election Results',
    retrievedAt: '2026-09-20',
    lastVerified: '2026-09-20',
    version: '2024 Assembly',
    notes: 'Official verified election result data for current MLAs.',
  },
];

export async function seedReference(prisma) {
  const wards = load('mumbai-wards.json');
  const acs = load('mumbai-acs.json');
  const pcs = load('mumbai-pcs.json');
  const categories = load('report-categories.json');
  const added = {};

  const insert = async (key, model, data) => {
    const { count } = await prisma[model].createMany({ data, skipDuplicates: true });
    added[key] = count;
  };

  await insert('dataSources', 'dataSource', DATA_SOURCES);
  await insert('categories', 'category', categories);
  await insert('parliamentaryConstituencies', 'parliamentaryConstituency',
    pcs.map((pc) => ({
      pcNumber: pc.pcNumber, pcName: pc.pcName, district: pc.district,
      mpName: pc.mpName, party: pc.party, source: pc.source, sourceDate: pc.sourceDate,
    })));
  await insert('wards', 'bmcWard',
    wards.map((w) => ({
      wardCode: w.wardCode, wardName: w.wardName, municipalBody: w.municipalBody, regionZone: w.regionZone,
      wardOfficeName: w.wardOfficeName, wardOfficeAddress: w.wardOfficeAddress,
      officialSourceUrl: w.officialSourceUrl, sourceLastVerified: w.sourceLastVerified,
      centerLatitude: w.centerLatitude, centerLongitude: w.centerLongitude,
      assistantCommissioner: w.assistantCommissioner, assistantCommissionerSource: w.assistantCommissionerSource,
    })));

  const pcIds = new Map((await prisma.parliamentaryConstituency.findMany({ select: { id: true, pcNumber: true } }))
    .map((p) => [p.pcNumber, p.id]));
  await insert('assemblyConstituencies', 'assemblyConstituency',
    acs.map((ac) => ({
      acNumber: ac.acNumber, acName: ac.acName, district: ac.district,
      centerLatitude: ac.centerLatitude, centerLongitude: ac.centerLongitude,
      pcId: pcIds.get(ac.pcNumber) ?? null,
    })));

  // Representatives have no natural unique key, so add an MLA/MP only for a constituency that
  // has no representative at all. Never duplicates, never replaces one edited in the database.
  const acRows = await prisma.assemblyConstituency.findMany({ select: { id: true, acNumber: true, _count: { select: { representatives: true } } } });
  const pcRows = await prisma.parliamentaryConstituency.findMany({ select: { id: true, pcNumber: true, _count: { select: { representatives: true } } } });
  let reps = 0;
  for (const row of acRows.filter((r) => r._count.representatives === 0)) {
    const ac = acs.find((a) => a.acNumber === row.acNumber);
    if (!ac?.representative) continue;
    await prisma.representative.create({
      data: {
        name: ac.representative, type: 'MLA', party: ac.party, partyShort: ac.partyShort, acId: row.id,
        source: 'Official Election Commission Results / Maharashtra CEO', verifiedAt: '2026-09-20', active: true,
        terms: { create: {
          electionCycle: '2024', constituencyName: `${ac.acNumber} - ${ac.acName}`,
          roleTitle: 'Member of Legislative Assembly (MLA)', startDate: '2024-11-23',
          officialSource: 'Election Commission of India / Govt of Maharashtra', verifiedAt: '2026-09-20',
        } },
      },
    });
    reps++;
  }
  for (const row of pcRows.filter((r) => r._count.representatives === 0)) {
    const pc = pcs.find((p) => p.pcNumber === row.pcNumber);
    if (!pc?.mpName) continue;
    await prisma.representative.create({
      data: {
        name: pc.mpName, type: 'MP', party: pc.party || 'Independent',
        partyShort: pc.party ? pc.party.substring(0, 4) : 'IND', pcId: row.id,
        source: 'Election Commission of India', verifiedAt: '2026-09-20', active: true,
        terms: { create: {
          electionCycle: '2024', constituencyName: `${pc.pcNumber} - ${pc.pcName}`,
          roleTitle: 'Member of Parliament (MP)', startDate: '2024-06-04',
          officialSource: 'Election Commission of India', verifiedAt: '2026-09-20',
        } },
      },
    });
    reps++;
  }
  added.representatives = reps;
  return added;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const prisma = new PrismaClient();
  try {
    const added = await seedReference(prisma);
    console.log(`[seed-reference] added ${JSON.stringify(added)}`);
  } finally {
    await prisma.$disconnect();
  }
}
