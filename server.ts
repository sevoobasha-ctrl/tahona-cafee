import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_BINARY_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const MAX_FILES = 10;
const MAX_TOTAL_ROWS = 400;
const MAX_BINARY_BYTES = 12 * 1024 * 1024; // 12 MB per binary file

const aiModel = 'gemini-helium';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'ملخص عربي واضح ومختصر لما تم فهمه من الملف أو الملفات المرفوعة.',
    },
    crossFileRelations: {
      type: 'array',
      items: { type: 'string' },
      description: 'العلاقات المكتشفة بين الملفات أو الشيتات المختلفة (مثل أصناف مشتركة بين المشتريات والجرد والمبيعات).',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'تحذيرات عامة حول البيانات (مثل صفوف ناقصة أو وحدات غير واضحة أو تواريخ مفقودة).',
    },
    ununderstoodNotes: {
      type: 'array',
      items: { type: 'string' },
      description: 'ملاحظات أو أسطر لم يتمكن الذكاء الاصطناعي من فهم معناها بدقة.',
    },
    records: {
      type: 'array',
      description: 'قائمة جميع السجلات المستخرجة والمصنفة من كل الملفات والشيتات.',
      items: {
        type: 'object',
        properties: {
          sourceFileName: { type: 'string' },
          sourceSheetName: { type: 'string' },
          rowIndex: { type: 'number' },
          detectedSection: {
            type: 'string',
            enum: [
              'items',
              'stock_balances',
              'outlet_invoices',
              'purchases',
              'transfers',
              'sales',
              'morning_stocktake',
              'evening_stocktake',
              'waste',
              'recipes',
              'suppliers',
              'unknown',
            ],
          },
          confidence: { type: 'number', description: 'درجة الثقة من 0 إلى 1' },
          reasoning: { type: 'string', description: 'سبب تصنيف هذا السجل في هذا القسم باللغة العربية' },
          rawText: { type: 'string', description: 'ملخص النص الأصلي للصف إن كان مفيدًا للمراجعة' },
          name: { type: 'string', description: 'اسم الصنف أو المنتج أو المورد' },
          category: {
            type: 'string',
            enum: ['coffee', 'dairy', 'sugar_syrups', 'packaging', 'kitchen', 'bar', 'cleaning', 'other'],
          },
          quantity: { type: 'number' },
          unit: { type: 'string', description: 'الوحدة كما وردت بالملف أو معيارية مثل g, kg, ml, l, pcs, box, pack' },
          packSize: {
            type: 'number',
            description: 'فقط إذا ذُكر عدد القطع داخل العبوة/الكرتونة صراحة في الملف. لا تخمّن أبدًا!',
          },
          warehouseId: {
            type: 'string',
            enum: ['main', 'cafe', 'bar', 'kitchen'],
          },
          fromWarehouse: {
            type: 'string',
            enum: ['main', 'cafe', 'bar', 'kitchen'],
          },
          toWarehouse: {
            type: 'string',
            enum: ['main', 'cafe', 'bar', 'kitchen'],
          },
          date: { type: 'string', description: 'التاريخ بصيغة YYYY-MM-DD أو ISO إن وجد' },
          unitPrice: { type: 'number' },
          totalPrice: { type: 'number' },
          minStock: { type: 'number' },
          supplier: { type: 'string' },
          invoiceNumber: { type: 'string' },
          employee: { type: 'string' },
          reason: { type: 'string' },
          notes: { type: 'string' },
          phone: { type: 'string' },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                itemName: { type: 'string' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
              },
              required: ['itemName', 'quantity', 'unit'],
            },
          },
          possibleDuplicateHint: {
            type: 'string',
            description: 'إذا لاحظت تطابقًا لغويًا مثل لبن/حليب/Milk أو تشابهًا مثل بن تركي وبن تركي فاتح اذكره هنا بوضوح دون دمجه.',
          },
        },
        required: ['sourceFileName', 'detectedSection', 'confidence', 'reasoning', 'name'],
      },
    },
  },
  required: ['summary', 'crossFileRelations', 'warnings', 'ununderstoodNotes', 'records'],
};

const SYSTEM_INSTRUCTION = `أنت محلل بيانات ومراجع محاسبي خبير لأنظمة إدارة مخزون الكافيهات ("جرد الكافية").
مهمتك قراءة جميع الملفات المرفوعة (جداول Excel/CSV متعددة الشيتات، فواتير PDF، أو صور الشيتات والفواتير) معًا، وفهم طبيعة كل صف ومجموعة بيانات بالاعتماد على **المعنى والسياق والعلاقات** وليس أسماء الأعمدة فقط.

الأقسام المستهدفة المعتمدة (detectedSection):
- items: تعريف أصناف أو خامات جديدة (اسم، تصنيف، وحدة، حد أدنى، مورد، سعر افتراضي).
- stock_balances: أرصدة مخزون حالية لمخزن معين أو أكثر.
- outlet_invoices: فواتير منفذ (توريد مباشر إلى مخزون الكافيه، غالبًا تحتوي على رقم فاتورة ومنفذ أو قائمة أصناف مستلمة للمحل).
- purchases: مشتريات خارجية (تضاف إلى المخزن الرئيسي، تحتوي على مورد وسعر/إجمالي وتاريخ).
- transfers: تحويلات أو صرف خامات من مخزن لآخر (مثل الرئيسي إلى الكافيه).
- sales: مبيعات مشروبات ومنتجات الكافيه (عدد أكواب/وحدات مباعة + سعر بيع أو إيراد).
- morning_stocktake: جرد الشيفت الصباحي أو رصيد افتتاحي/إقفال صباحي.
- evening_stocktake: جرد الشيفت المسائي أو رصيد افتتاحي/إقفال مسائي.
- waste: هالك وتالف ومسكوب ومنتهي الصلاحية.
- recipes: وصفات ومقادير مشروبات (اسم المشروب + قائمة خامات بمقاديرها ووحداتها).
- suppliers: قائمة أو سجل الموردين (اسم المورد، هاتف، ملاحظات).
- unknown: أي بيانات غامضة أو غير مفهومة لا يمكن تصنيفها بأمان.

قواعد صارمة للأمان والدقة:
1. لا تخمّن أبدًا أي تحويل غير مؤكد من عبوة/كرتونة/علبة إلى قطعة! لا تملأ packSize إلا إذا كان الرقم مذكورًا صراحةً في الملف (مثال: "كرتونة 12 علبة" أو "باكت 50 كوب").
2. حافظ على دقة الأرقام، الكسور العشرية، التواريخ (YYYY-MM-DD)، والوحدات كما هي.
3. للكميات بـ "كيلو/kg/كجم" أو "جرام/g/جم" أو "لتر/l" أو "مل/ml" أو "قطعة/pcs"، احتفظ بالوحدة الواضحة.
4. لا تدمج الأصناف المختلفة تلقائيًا. إذا وجدت اختلافًا في الكتابة مثل "لبن" و"حليب" و"Milk"، أو تشابهًا مثل "بن تركي" و"بن تركي فاتح"، أخرجهما بأسمائهما الأصلية واكتب ملاحظة في possibleDuplicateHint حتى يقرر المستخدم بنفسه.
5. إذا كان الملف يحتوي على عدة شيتات أو تم رفع عدة ملفات معًا، اربط البيانات المشتركة واذكر العلاقات في crossFileRelations.
6. أي سطر غير مفهوم أو تالف أو بدون اسم صنف واضح ضعه في unknown أو اذكره في ununderstoodNotes.
7. أعد النتيجة بالعربية الواضحة ووفق مخطط JSON المحدد فقط.`;

interface IncomingTabularSheet {
  sheetName: string;
  headers: string[];
  rows: (string | number | boolean | null)[][];
  totalRows: number;
}

interface IncomingFilePayload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'tabular' | 'document' | 'image';
  sheets?: IncomingTabularSheet[];
  base64Data?: string;
}

interface ExistingCatalogContext {
  items: { id: string; name: string; unit: string; category: string; supplier: string }[];
  suppliers: string[];
  recipes: string[];
  recentInvoiceNumbers: string[];
}

function sanitizeFileName(name: unknown): string {
  const s = String(name ?? 'file').replace(/[^\w.\-\u0600-\u06FF ]/g, '_').trim();
  return s.slice(0, 120) || 'file';
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const lower = rawMsg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'تعذر التحقق من مفتاح Gemini API على الخادم. يرجى التأكد من إعداده بشكل صحيح في لوحة الإعدادات (Settings > Secrets).',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'تم تجاوز حصة طلبات Gemini API حاليًا. انتظر لحظة ثم أعد المحاولة أو راجع خطة الاستخدام في Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'نموذج الذكاء الاصطناعي المطلوب غير متاح حاليًا. يرجى إعادة المحاولة لاحقًا.',
    };
  }
  return {
    status: 500,
    message: `حدث خطأ أثناء تحليل الملف بالذكاء الاصطناعي: ${rawMsg.slice(0, 220)}`,
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/ai-import/status', (_req: Request, res: Response) => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({ configured, model: aiModel });
  });

  app.post('/api/ai-import/analyze', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'خدمة الذكاء الاصطناعي غير مفعلة حاليًا على الخادم لأن مفتاح GEMINI_API_KEY غير مضبوط. يرجى إضافته في Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      files?: IncomingFilePayload[];
      catalog?: ExistingCatalogContext;
      currency?: string;
    };

    if (!body || !Array.isArray(body.files) || body.files.length === 0) {
      res.status(400).json({ error: 'يرجى رفع ملف واحد على الأقل لتحليله.' });
      return;
    }

    if (body.files.length > MAX_FILES) {
      res.status(400).json({ error: `الحد الأقصى هو ${MAX_FILES} ملفات في العملية الواحدة.` });
      return;
    }

    const contentBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];

    const catalog = body.catalog || {
      items: [],
      suppliers: [],
      recipes: [],
      recentInvoiceNumbers: [],
    };
    const currency = String(body.currency || 'ج.م').slice(0, 12);

    const contextHeaderLines = [
      `العملة المستخدمة في النظام: ${currency}`,
      `عدد الملفات المرفوعة في هذه العملية: ${body.files.length}`,
      'الأصناف الموجودة حاليًا في النظام (للمقارنة وكشف التكرار/المرادفات دون دمج تلقائي):',
      JSON.stringify(catalog.items.slice(0, 200)),
      `الموردون الحاليون: ${JSON.stringify(catalog.suppliers.slice(0, 100))}`,
      `أسماء الوصفات الحالية: ${JSON.stringify(catalog.recipes.slice(0, 100))}`,
      `أرقام فواتير المنفذ الأخيرة: ${JSON.stringify(catalog.recentInvoiceNumbers.slice(0, 80))}`,
      '--- محتوى الملفات المرفوعة ---',
    ];

    contentBlocks.push({ type: 'text', text: contextHeaderLines.join('\n') });

    let totalRowsSent = 0;

    for (const file of body.files) {
      const safeName = sanitizeFileName(file.fileName);
      if (file.kind === 'tabular') {
        const sheets = Array.isArray(file.sheets) ? file.sheets : [];
        if (sheets.length === 0) {
          contentBlocks.push({
            type: 'text',
            text: `ملف جدولي: "${safeName}" (لا يحتوي على أوراق صالحة للقراءة).`,
          });
          continue;
        }
        for (const sheet of sheets.slice(0, 15)) {
          const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
          const remainingBudget = Math.max(0, MAX_TOTAL_ROWS - totalRowsSent);
          const slicedRows = rows.slice(0, remainingBudget);
          totalRowsSent += slicedRows.length;

          contentBlocks.push({
            type: 'text',
            text: [
              `ملف: "${safeName}" | شيت: "${sanitizeFileName(sheet.sheetName)}" | إجمالي الصفوف بالملف: ${Number(sheet.totalRows || rows.length)} | الصفوف المرسلة للتحليل: ${slicedRows.length}`,
              `رؤوس الأعمدة (للاستدلال فقط وليس كشرط وحيد): ${JSON.stringify(sheet.headers || [])}`,
              `بيانات الصفوف (مع الحفاظ على أنواع البيانات والتواريخ والأرقام):`,
              JSON.stringify(slicedRows),
            ].join('\n'),
          });
        }
      } else if (file.kind === 'document' || file.kind === 'image') {
        const mime = String(file.mimeType || '').toLowerCase();
        if (!ALLOWED_BINARY_MIME_TYPES.has(mime)) {
          res.status(400).json({
            error: `نوع الملف "${safeName}" (${mime || 'غير معروف'}) غير مدعوم. الأنواع المسموحة: XLSX, XLS, CSV, PDF, PNG, JPG, WEBP.`,
          });
          return;
        }
        const b64 = String(file.base64Data || '').trim();
        if (!b64) {
          res.status(400).json({ error: `بيانات الملف "${safeName}" فارغة أو تالفة.` });
          return;
        }
        const approxBytes = Math.floor((b64.length * 3) / 4);
        if (approxBytes > MAX_BINARY_BYTES) {
          res.status(400).json({
            error: `حجم الملف "${safeName}" يتجاوز الحد المسموح (12 ميجابايت).`,
          });
          return;
        }

        const blockType = mime === 'application/pdf' ? 'document' : 'image';
        contentBlocks.push({
          type: 'text',
          text: `الملف التالي بعنوان "${safeName}" (${blockType === 'document' ? 'مستند PDF' : 'صورة شيت أو فاتورة'}): اقرأ جميع الجداول والأصناف والكميات والأسعار والتواريخ والأرقام الموجودة به بدقة وضع sourceFileName="${safeName}".`,
        });
        contentBlocks.push({
          type: blockType,
          mime_type: mime === 'image/jpg' ? 'image/jpeg' : mime,
          data: b64,
        });
      } else {
        res.status(400).json({ error: `صيغة غير مدعومة للملف "${safeName}".` });
        return;
      }
    }

    contentBlocks.push({
      type: 'text',
      text: 'حلل جميع الملفات السابقة معًا، وصنف كل سجل بدقة، وحدد العلاقات بين الملفات، وأخرج النتيجة مطابقة لمخطط JSON المحدد.',
    });

    try {
      const interaction = await ai.interactions.create({
        model: aiModel,
        input: contentBlocks,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawOutput = interaction.output_text;
      if (!rawOutput || !rawOutput.trim()) {
        res.status(502).json({
          error: 'لم يُرجع نموذج الذكاء الاصطناعي بيانات قابلة للتحليل من هذه الملفات. حاول مرة أخرى أو تحقق من وضوح الملف.',
        });
        return;
      }

      const parsed = JSON.parse(stripJsonFences(rawOutput)) as {
        summary?: string;
        crossFileRelations?: string[];
        warnings?: string[];
        ununderstoodNotes?: string[];
        records?: unknown[];
      };

      res.json({
        model: aiModel,
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        crossFileRelations: Array.isArray(parsed.crossFileRelations) ? parsed.crossFileRelations : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        ununderstoodNotes: Array.isArray(parsed.ununderstoodNotes) ? parsed.ununderstoodNotes : [],
        records: Array.isArray(parsed.records) ? parsed.records : [],
        totalRowsScanned: totalRowsSent,
      });
    } catch (err) {
      console.error('AI Smart Import error:', err);
      const mapped = extractGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai-ask', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'مفتاح الذكاء الاصطناعي غير مضبوط على الخادم حاليًا.',
      });
      return;
    }

    const body = req.body as { question?: unknown; snapshot?: unknown };
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (!question || question.length > 500) {
      res.status(400).json({ error: 'يرجى كتابة سؤال واضح لا يتجاوز 500 حرف.' });
      return;
    }

    const snapshotJson = JSON.stringify(body?.snapshot ?? {}).slice(0, 18000);

    try {
      const interaction = await ai.interactions.create({
        model: aiModel,
        system_instruction:
          'أنت محلل مخزون ومحاسب كافيهات دقيق. أجب عن سؤال المستخدم باللغة العربية الفصحى المختصرة والواضحة اعتمادًا فقط على بيانات الكافيه المرفقة في JSON. إذا لم تتوفر المعلومة المطلوبة في البيانات فقل ذلك بصراحة دون افتراض أرقام. اذكر الأرقام والوحدات بوضوح في فقرة أو نقاط قصيرة جدًا (حد أقصى 4 أسطر).',
        input: `بيانات الكافيه الحالية (JSON):\n${snapshotJson}\n\nسؤال المستخدم: ${question}`,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'لم يتمكن المساعد من توليد إجابة واضحة. حاول إعادة صياغة السؤال.' });
        return;
      }
      res.json({ answer, model: aiModel });
    } catch (err) {
      console.error('AI Ask Data error:', err);
      const mapped = extractGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        const indexPath = path.resolve(distDir, 'index.html');
        if (indexPath.startsWith(distDir + path.sep) && fs.existsSync(indexPath)) {
          res.sendFile(indexPath);
        } else {
          res.status(404).send('Build not found');
        }
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
