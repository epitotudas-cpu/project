import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import {
  createEmptySceneProject,
  createDefaultSceneObject,
  createInteractiveTask,
  type Model3DSceneProject,
} from '../../src/lib/model3dScene';
import { exportSceneToGlb } from '../../src/lib/model3dGlbExport';

const MOCK_COURSE_SLUG = 'e2e-local-7f3';
const MOCK_MODEL_URL = 'https://models.epitotudas.hu/e2e-local-7f3.glb';

test.use({ serviceWorkers: 'block' });

const SEQUENCE_STEPS = [
  { id: 'seq-1', label: 'Kitűzés' },
  { id: 'seq-2', label: 'Földmunka' },
  { id: 'seq-3', label: 'Zsaluzat' },
  { id: 'seq-4', label: 'Vasalás' },
  { id: 'seq-5', label: 'Betonozás' },
];

let prevFileReader: typeof globalThis.FileReader | undefined;

function installNodeFileReaderPolyfill() {
  prevFileReader = globalThis.FileReader;
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReaderPolyfill {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;

      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onload?.();
            this.onloadend?.();
          })
          .catch((err) => {
            this.onerror?.(err);
            this.onloadend?.();
          });
      }
    }
    globalThis.FileReader = NodeFileReaderPolyfill as unknown as typeof FileReader;
  }
}

function restoreNodeFileReaderPolyfill() {
  globalThis.FileReader = prevFileReader as typeof FileReader;
}

function buildTestSceneAndCourse(): { project: Model3DSceneProject; course: Record<string, unknown> } {
  const base = createEmptySceneProject('m');
  const objLeft = {
    ...createDefaultSceneObject('box', 1, 0),
    name: 'Bal oldali alaptest',
    position: { x: -2.6, y: 0, z: 0 },
    scale: { x: 2.2, y: 2.2, z: 2.2 },
  };
  const objRight = {
    ...createDefaultSceneObject('cylinder', 2, 1),
    name: 'Jobb oldali pillér',
    position: { x: 2.6, y: 0, z: 0 },
    scale: { x: 2.2, y: 2.2, z: 2.2 },
  };

  const t1 = createInteractiveTask([], objLeft.id, {
    type: 'object_recognition',
    title: '1. feladat – Alaptest',
    prompt: 'Válaszd ki a bal oldali alaptestet!',
    explanation: 'A téglatest jelöli a bal oldali alaptestet.',
    points: 10,
  })!;

  const t2 = createInteractiveTask([t1], [objLeft.id, objRight.id], {
    type: 'multi_object_recognition',
    title: '2. feladat – Mindkét elem',
    prompt: 'Jelöld ki mindkét szerkezeti elemet!',
    explanation: 'Mindkét elem része a tartószerkezetnek.',
    allowPartialCredit: true,
    points: 20,
  })!;

  const t3 = createInteractiveTask([t1, t2], '', {
    type: 'execution_sequence',
    title: '3. feladat – Kivitelezési sorrend',
    prompt: 'Állítsd helyes sorrendbe a kivitelezési lépéseket!',
    explanation: 'A helyes sorrend: Kitűzés → Földmunka → Zsaluzat → Vasalás → Betonozás.',
    sequenceItems: SEQUENCE_STEPS,
    allowPartialCredit: true,
    points: 20,
  })!;

  const t4 = createInteractiveTask([t1, t2, t3], [objLeft.id], {
    type: 'error_identification',
    title: '4. feladat – Hibaazonosítás',
    prompt: 'Keresd meg a hibás elemet és válaszd ki a hiba okát!',
    errorCategory: 'execution',
    diagnosisOptions: [
      { id: 'diag-ok', label: 'Hiányzó kengyel a sarokzónában', isCorrect: true },
      { id: 'diag-bad', label: 'Eltérő felületi színárnyalat', isCorrect: false },
    ],
    allowPartialCredit: true,
    explanation: 'A sarokzónában a kengyelezés elengedhetetlen.',
    points: 20,
  })!;

  const t5 = createInteractiveTask([t1, t2, t3, t4], '', {
    type: 'process_decision',
    title: '5. feladat – Kivitelezési döntés',
    prompt: 'Mi a következő helyes lépés betonozás előtt?',
    decisionOptions: [
      {
        id: 'dec-ok',
        label: 'A betonacél-elhelyezés és betonfedés ellenőrzése',
        isCorrect: true,
        feedback: 'Betonozás előtt a vasalás ellenőrzése kötelező.',
      },
      {
        id: 'dec-bad1',
        label: 'A zsaluzat azonnali eltávolítása',
        isCorrect: false,
        feedback: 'A zsaluzat nem bontható el betonozás előtt.',
      },
      {
        id: 'dec-bad2',
        label: 'A födém terhelése',
        isCorrect: false,
        feedback: 'Friss vagy öntetlen szerkezet nem terhelhető.',
      },
    ],
    explanation: 'A betonozás előtti átvétel védi a szerkezet teherbírását.',
    points: 30,
  })!;

  const project: Model3DSceneProject = {
    ...base,
    objects: [objLeft, objRight],
    interactiveTasks: [t1, t2, t3, t4, t5],
  };

  const course = {
    id: 'course-e2e-local-7f3',
    slug: MOCK_COURSE_SLUG,
    title: 'E2E 3D Interaktív Feladatok (Lokális Teszt)',
    subtitle: 'Helyi memóriás teszttananyag',
    category: 'Szerkezetépítés',
    difficulty: 'Kezdő',
    audience: 'Mindenki',
    status: 'published',
    estimated_minutes: 10,
    related_quiz_ids: [],
    created_at: '2026-12-31T10:00:00.000Z',
    updated_at: '2026-12-31T10:00:00.000Z',
    chapters: [
      {
        id: 'ch-e2e-1',
        title: '3D Feladatok',
        duration_minutes: 10,
        content: `[EPITOTUDAS_BLOCKS_DATA:${JSON.stringify({
          blocks: [
            {
              id: 'blk-3d-e2e-1',
              type: 'model_3d',
              modelUrl: MOCK_MODEL_URL,
              modelFormat: 'glb',
              title: 'E2E 3D Tesztmodell',
              cameraControls: true,
              autoRotate: false,
              sceneData: project,
            },
          ],
          seo: {},
          sources: [],
        })}]`,
      },
    ],
  };

  return { project, course };
}

async function setupIsolatedRoutes(
  page: Page,
  course: Record<string, unknown>,
  glbBytes: Buffer,
  attemptedWrites: string[],
) {
  await page.route('https://models.epitotudas.hu/**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET' && req.url() === MOCK_MODEL_URL) {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'model/gltf-binary',
          'Access-Control-Allow-Origin': '*',
        },
        body: glbBytes,
      });
      return;
    }
    attemptedWrites.push(`${req.method()} ${req.url()}`);
    await route.abort();
  });

  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method().toUpperCase();

    if (url.includes('/rpc/get_published_learning_courses')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([course]),
      });
      return;
    }

    const isReadRpc = method === 'POST' && /\/rpc\/(get_|list_|fetch_)/.test(url);
    if (isReadRpc) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
      return;
    }

    if (method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE') {
      attemptedWrites.push(`${method} ${url}`);
      await route.abort();
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route('**/functions/v1/**', async (route) => {
    const req = route.request();
    attemptedWrites.push(`${req.method()} ${req.url()}`);
    await route.abort();
  });
}

async function clickCanvasSide(
  canvas: ReturnType<Page['locator']>,
  canvasWidth: number,
  canvasHeight: number,
  side: 'left' | 'right',
  verifyLocator: ReturnType<Page['locator']>,
) {
  const xFractions =
    side === 'left'
      ? [0.42, 0.45, 0.39, 0.47, 0.36]
      : [0.58, 0.55, 0.61, 0.53, 0.64];
  const yFractions = [0.5, 0.46, 0.54, 0.42, 0.58];

  for (const xf of xFractions) {
    for (const yf of yFractions) {
      await canvas.click({
        position: {
          x: Math.round(canvasWidth * xf),
          y: Math.round(canvasHeight * yf),
        },
      });
      if (await verifyLocator.isVisible().catch(() => false)) {
        return;
      }
    }
  }
}

async function runFullStudentFlow(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto(`/#course-detail/${MOCK_COURSE_SLUG}`, { waitUntil: 'domcontentloaded' });

  const loadBtn = page.getByRole('button', { name: /3D modell betöltése/i });
  await expect(loadBtn).toBeVisible({ timeout: 20_000 });
  await loadBtn.click();

  const taskRegion = page.getByRole('region', { name: 'Interaktív 3D feladatok' });
  await expect(taskRegion).toBeVisible({ timeout: 20_000 });

  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await canvas.scrollIntoViewIfNeeded();
  const canvasBox = await canvas.boundingBox();
  expect(canvasBox).not.toBeNull();
  const cw = canvasBox!.width;
  const ch = canvasBox!.height;

  // Check initial task 1 state
  await expect(taskRegion.getByText('1 / 5')).toBeVisible();
  await expect(taskRegion.getByText('Válaszd ki a bal oldali alaptestet!')).toBeVisible();

  // A) object_recognition: wrong object -> feedback -> right object -> score -> next
  await clickCanvasSide(
    canvas,
    cw,
    ch,
    'right',
    taskRegion.getByText('Ez nem a keresett szerkezeti elem. Próbáld újra!'),
  );
  await expect(
    taskRegion.getByText('Ez nem a keresett szerkezeti elem. Próbáld újra!'),
  ).toBeVisible();

  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Helyes válasz!'));
  await expect(taskRegion.getByText('Helyes válasz!')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 10 / 100')).toBeVisible();

  await taskRegion.getByRole('button', { name: /Következő feladat/i }).click();

  // B) multi_object_recognition: verify state reset, select/deselect, partial credit, retry, full credit
  await expect(taskRegion.getByText('2 / 5')).toBeVisible();
  await expect(taskRegion.getByText('Helyes válasz!')).toHaveCount(0);
  await expect(taskRegion.getByText('Kijelölve: 0 / 2 elem')).toBeVisible();

  // Select left object, then deselect it
  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 1 / 2 elem'));
  await expect(taskRegion.getByText('Kijelölve: 1 / 2 elem')).toBeVisible();

  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 0 / 2 elem'));
  await expect(taskRegion.getByText('Kijelölve: 0 / 2 elem')).toBeVisible();

  // Select only left object -> submit partial credit
  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 1 / 2 elem'));
  await expect(taskRegion.getByText('Kijelölve: 1 / 2 elem')).toBeVisible();
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();

  await expect(taskRegion.getByText(/Részben helyes válasz \(10 \/ 20 pont\)/)).toBeVisible();
  await expect(taskRegion.getByText('Helyes: 1 · Hiányzó: 1 · Téves: 0')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 20 / 100')).toBeVisible();

  // Retry -> select both objects -> submit full credit (better score preserved)
  await taskRegion.getByRole('button', { name: /Újrapróbálás/i }).click();
  await expect(taskRegion.getByText('Kijelölve: 0 / 2 elem')).toBeVisible();

  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 1 / 2 elem'));
  await clickCanvasSide(canvas, cw, ch, 'right', taskRegion.getByText('Kijelölve: 2 / 2 elem'));
  await expect(taskRegion.getByText('Kijelölve: 2 / 2 elem')).toBeVisible();
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();

  await expect(taskRegion.getByText('Minden helyes elemet megtaláltál!')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 30 / 100')).toBeVisible();

  await taskRegion.getByRole('button', { name: /Következő feladat/i }).click();

  // C) execution_sequence: verify shuffled, canvas click ignored, reorder, wrong submit, retry, canonical submit
  await expect(taskRegion.getByText('3 / 5')).toBeVisible();
  await expect(taskRegion.getByText('Minden helyes elemet megtaláltál!')).toHaveCount(0);

  const listItems = taskRegion.locator('ul li');
  await expect(listItems).toHaveCount(5);

  const initialTexts = await listItems.allTextContents();
  const canonicalTexts = SEQUENCE_STEPS.map((s, idx) => `${idx + 1}. ${s.label}`);
  expect(initialTexts).not.toEqual(canonicalTexts);

  // Clicking 3D canvas must NOT alter execution_sequence state or order
  await canvas.click({ position: { x: Math.round(cw * 0.42), y: Math.round(ch * 0.5) } });
  await canvas.click({ position: { x: Math.round(cw * 0.58), y: Math.round(ch * 0.5) } });
  expect(await listItems.allTextContents()).toEqual(initialTexts);

  // Submit current shuffled (wrong) order
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await expect(taskRegion.getByText(/Helyes pozíciók:/)).toBeVisible();

  // Retry resets evaluation and keeps shuffled order
  await taskRegion.getByRole('button', { name: /Újrapróbálás/i }).click();
  await expect(taskRegion.getByRole('button', { name: /Ellenőrzés/i })).toBeVisible();

  // Arrange all 5 steps into exact canonical order using Lépés feljebb buttons
  for (let targetIdx = 0; targetIdx < SEQUENCE_STEPS.length; targetIdx++) {
    const label = SEQUENCE_STEPS[targetIdx].label;
    for (let guard = 0; guard < 10; guard++) {
      const texts = await listItems.allTextContents();
      const currentIdx = texts.findIndex((t) => t.includes(label));
      if (currentIdx === targetIdx) break;
      if (currentIdx > targetIdx) {
        await taskRegion.getByRole('button', { name: `Lépés feljebb (${label})` }).click();
      } else {
        await taskRegion.getByRole('button', { name: `Lépés lejjebb (${label})` }).click();
      }
    }
  }

  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await expect(taskRegion.getByText('Helyes kivitelezési sorrend!')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 50 / 100')).toBeVisible();

  await taskRegion.getByRole('button', { name: /Következő feladat/i }).click();

  // D) error_identification (two-stage): select/deselect, wrong diagnosis, retry, full credit
  await expect(taskRegion.getByText('4 / 5')).toBeVisible();
  await expect(taskRegion.getByText('Helyes kivitelezési sorrend!')).toHaveCount(0);
  await expect(taskRegion.getByText('Kivitelezési hiba')).toBeVisible();

  // Select wrong object, then deselect it
  await clickCanvasSide(canvas, cw, ch, 'right', taskRegion.getByText('Kijelölve: 1 elem'));
  await expect(taskRegion.getByText('Kijelölve: 1 elem')).toBeVisible();
  await clickCanvasSide(canvas, cw, ch, 'right', taskRegion.getByText('Kijelölve: 0 elem'));
  await expect(taskRegion.getByText('Kijelölve: 0 elem')).toBeVisible();

  // Select left error object and check Step 1
  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 1 elem'));
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await expect(taskRegion.getByText(/1\. lépés – Helyes: 1 · Hiányzó: 0 · Téves: 0 \(10 \/ 10 pont\)/)).toBeVisible();

  // Step 2: pick wrong diagnosis -> 10 + 0 = 10 / 20 -> total 60 / 100
  await taskRegion.getByText('Eltérő felületi színárnyalat').click();
  await taskRegion.getByRole('button', { name: /Végleges értékelés/i }).click();
  await expect(taskRegion.getByText(/Objektum: 10 \/ 10 pont · Diagnózis: 0 \/ 10 pont · Összesen: 10 \/ 20 pont/)).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 60 / 100')).toBeVisible();

  // Retry -> select error object + right diagnosis -> 20 / 20 -> total 70 / 100
  await taskRegion.getByRole('button', { name: /Újrapróbálás/i }).click();
  await expect(taskRegion.getByText('Kijelölve: 0 elem')).toBeVisible();
  await clickCanvasSide(canvas, cw, ch, 'left', taskRegion.getByText('Kijelölve: 1 elem'));
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await taskRegion.getByText('Hiányzó kengyel a sarokzónában').click();
  await taskRegion.getByRole('button', { name: /Végleges értékelés/i }).click();
  await expect(taskRegion.getByText('Hibátlan hibaazonosítás és diagnózis!')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 70 / 100')).toBeVisible();

  await taskRegion.getByRole('button', { name: /Következő feladat/i }).click();

  // E) process_decision: change selection before check, wrong check, retry, right check, summary
  await expect(taskRegion.getByText('5 / 5')).toBeVisible();
  await expect(taskRegion.getByText('Hibátlan hibaazonosítás és diagnózis!')).toHaveCount(0);
  await expect(taskRegion.getByText('Mi a következő helyes lépés betonozás előtt?')).toBeVisible();

  // Select wrong option, then change selection before checking
  await taskRegion.getByText('A zsaluzat azonnali eltávolítása').click();
  await taskRegion.getByText('A födém terhelése').click();
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await expect(taskRegion.getByText('A választott lépés nem pontos.')).toBeVisible();
  await expect(taskRegion.getByText('Friss vagy öntetlen szerkezet nem terhelhető.')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 70 / 100')).toBeVisible();

  // Retry -> select right option -> 30 / 30 -> total 100 / 100
  await taskRegion.getByRole('button', { name: /Újrapróbálás/i }).click();
  await taskRegion.getByText('A betonacél-elhelyezés és betonfedés ellenőrzése').click();
  await taskRegion.getByRole('button', { name: /Ellenőrzés/i }).click();
  await expect(taskRegion.getByText('Helyes kivitelezési lépés!')).toBeVisible();
  await expect(taskRegion.getByText('Pontszám: 100 / 100')).toBeVisible();

  await taskRegion.getByRole('button', { name: /Összegzés/i }).click();
  await expect(taskRegion.getByText('Minden feladat megoldva!')).toBeVisible();
  await expect(taskRegion.getByText(/Megoldva: 5 \/ 5/)).toBeVisible();
  await expect(taskRegion.getByText(/Elért pontszám: 100 \/ 100/)).toBeVisible();

  // Check horizontal overflow & console/page errors
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasOverflow).toBe(false);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
}

test.describe('7F-3 Student Model3DViewer E2E (isolated local mock data)', () => {
  let glbBytes: Buffer;
  let courseData: Record<string, unknown>;

  test.beforeAll(async () => {
    installNodeFileReaderPolyfill();
    const built = buildTestSceneAndCourse();
    courseData = built.course;
    const exported = await exportSceneToGlb(built.project);
    if (!exported.ok) {
      throw new Error(`GLB export failed: ${exported.error}`);
    }
    glbBytes = Buffer.from(exported.bytes);
  });

  test.afterAll(() => {
    restoreNodeFileReaderPolyfill();
  });

  test('Desktop (1280x800): completes all 3 task types in one student session', async ({ page }) => {
    const attemptedWrites: string[] = [];
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupIsolatedRoutes(page, courseData, glbBytes, attemptedWrites);
    await runFullStudentFlow(page);
    expect(attemptedWrites).toEqual([]);
  });

  test('Mobile (390x844): completes all 3 task types in one student session without overflow', async ({
    page,
  }) => {
    const attemptedWrites: string[] = [];
    await page.setViewportSize({ width: 390, height: 844 });
    await setupIsolatedRoutes(page, courseData, glbBytes, attemptedWrites);
    await runFullStudentFlow(page);
    expect(attemptedWrites).toEqual([]);
  });
});

test.describe('External GLB (objects: []) student Model3DViewer E2E', () => {
  const realGlbPath =
    'C:/Users/User/.gemini/antigravity/brain/8d78cc17-2448-4a3e-81a7-ad1909408243/.user_uploaded/media_1798736150855_0506cfdc.glb';

  async function verifyExternalGlbViewer(page: Page, viewport: { width: number; height: number }) {
    test.skip(!fs.existsSync(realGlbPath), 'Real column formwork GLB fixture not present on disk');
    const glbBytes = fs.readFileSync(realGlbPath);
    const faultyId = 'FAULTY_diagonal_brace_front_right_loose_upper_connection';

    const base = createEmptySceneProject('m');
    const errTask = createInteractiveTask([], [faultyId], {
      type: 'error_identification',
      title: 'Oszlopzsaluzat hibás merevítése',
      prompt:
        'Vizsgáld meg a 3D oszlopzsaluzatot, keresd meg a hibás merevítési kapcsolatot, majd válaszd ki a hiba szakmai okát.',
      errorCategory: 'execution',
      diagnosisOptions: [
        {
          id: 'd1',
          label: 'A ferde támasz felső csatlakozása nincs megfelelően rögzítve.',
          isCorrect: true,
        },
        { id: 'd2', label: 'A zsalutábla felülete túl sima.', isCorrect: false },
        { id: 'd3', label: 'A zsaluzat magassága miatt minden ferde támasz felesleges.', isCorrect: false },
        { id: 'd4', label: 'A talplemez színe nem megfelelő.', isCorrect: false },
      ],
      points: 100,
    })!;

    const project: Model3DSceneProject = {
      ...base,
      objects: [],
      externalObjectIds: [faultyId, 'diagonal_brace_front_left', 'form_panel_front'],
      interactiveTasks: [errTask],
    };

    const course = {
      id: 'course-e2e-external-glb',
      slug: MOCK_COURSE_SLUG,
      title: 'Oszlopzsaluzat hibás merevítése',
      subtitle: 'Zsaluzás és dúcolás',
      category: 'Zsaluzás és dúcolás',
      difficulty: 'Kezdő',
      audience: 'Mindenki',
      status: 'published',
      estimated_minutes: 10,
      related_quiz_ids: [],
      created_at: '2026-12-31T10:00:00.000Z',
      updated_at: '2026-12-31T10:00:00.000Z',
      chapters: [
        {
          id: 'ch-ext-1',
          title: '3D Hibaazonosítás',
          duration_minutes: 10,
          content: `[EPITOTUDAS_BLOCKS_DATA:${JSON.stringify({
            blocks: [
              {
                id: 'blk-ext-1',
                type: 'model_3d',
                modelUrl: MOCK_MODEL_URL,
                modelFormat: 'glb',
                title: 'Oszlopzsaluzat hibás merevítése',
                cameraControls: true,
                autoRotate: false,
                sceneData: project,
              },
            ],
            seo: {},
            sources: [],
          })}]`,
        },
      ],
    };

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const attemptedWrites: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize(viewport);
    await setupIsolatedRoutes(page, course, glbBytes, attemptedWrites);
    await page.goto(`/#course-detail/${MOCK_COURSE_SLUG}`, { waitUntil: 'domcontentloaded' });

    const loadBtn = page.getByRole('button', { name: /3D modell betöltése/i });
    await expect(loadBtn).toBeVisible({ timeout: 20_000 });
    await loadBtn.click();

    const taskRegion = page.getByRole('region', { name: 'Interaktív 3D feladatok' });
    await expect(taskRegion).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 });
    await expect(taskRegion.getByText('1 / 1')).toBeVisible();
    await expect(taskRegion.getByText('Pontszám: 0 / 100')).toBeVisible();
    await expect(taskRegion.getByText('Oszlopzsaluzat hibás merevítése')).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(attemptedWrites).toEqual([]);
  }

  test('Desktop (1280x800): loads real external GLB and activates error_identification task without primitives', async ({
    page,
  }) => {
    await verifyExternalGlbViewer(page, { width: 1280, height: 800 });
  });

  test('Mobile (390x844): loads real external GLB and activates error_identification task without overflow', async ({
    page,
  }) => {
    await verifyExternalGlbViewer(page, { width: 390, height: 844 });
  });
});
