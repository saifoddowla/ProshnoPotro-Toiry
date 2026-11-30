import fs from 'fs';
import path from 'path';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { Router } from 'express';
import { formatDuration, formatNumberByLang } from '../../../shared/i18n';
import { QuestionBlock, QuestionPaper } from '../../../shared/types';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, requireAuth } from '../../middleware/auth';
import { isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const exportRouter = Router();

function loadMandatoryLogoBuffer(): Buffer | null {
  try {
    const logoPath = path.resolve(process.cwd(), 'public/assets/aistudio/Logo_Site_ccfa0212.png');
    if (fs.existsSync(logoPath)) {
      return fs.readFileSync(logoPath);
    }
  } catch {
    // ignore missing file
  }
  return null;
}

function buildQuestionParagraphs(q: QuestionBlock, includeAnswerKey: boolean): Paragraph[] {
  const paragraphs: Paragraph[] = [];

  if (q.pageBreakBefore) {
    paragraphs.push(new Paragraph({ children: [new PageBreak()] }));
  }

  const headerRuns: TextRun[] = [
    new TextRun({
      text: `${q.numberLabel}। `,
      bold: true,
      font: q.formatting?.fontFamily || 'Hind Siliguri',
      size: (q.formatting?.fontSize || 12) * 2,
    }),
    new TextRun({
      text: q.text,
      bold: Boolean(q.formatting?.bold),
      italics: Boolean(q.formatting?.italic),
      underline: q.formatting?.underline ? {} : undefined,
      font: q.formatting?.fontFamily || 'Hind Siliguri',
      size: (q.formatting?.fontSize || 12) * 2,
    }),
    new TextRun({
      text: `   [${q.marks}]`,
      bold: true,
      font: 'Hind Siliguri',
      size: 20,
      color: '334155',
    }),
  ];

  paragraphs.push(
    new Paragraph({
      children: headerRuns,
      spacing: { before: 140, after: 60 },
      alignment:
        q.formatting?.align === 'center'
          ? AlignmentType.CENTER
          : q.formatting?.align === 'right'
            ? AlignmentType.RIGHT
            : AlignmentType.LEFT,
    })
  );

  if (q.formulaLatex) {
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `সূত্র / Formula: ${q.formulaLatex}`,
            italics: true,
            font: 'IBM Plex Mono',
            size: 20,
          }),
        ],
        indent: { left: 360 },
        spacing: { after: 60 },
      })
    );
  }

  if (q.options && q.options.length > 0) {
    const optionLabels = ['ক', 'খ', 'গ', 'ঘ', 'ঙ'];
    const optText = q.options
      .map((opt, i) => `(${optionLabels[i] || i + 1}) ${opt}`)
      .join('    ');
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: optText,
            font: 'Hind Siliguri',
            size: 22,
          }),
        ],
        indent: { left: 360 },
        spacing: { after: 60 },
      })
    );
  }

  if (q.subQuestions && q.subQuestions.length > 0) {
    for (const sq of q.subQuestions) {
      paragraphs.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${sq.label}) ${sq.text} `,
              font: 'Hind Siliguri',
              size: 22,
            }),
            new TextRun({
              text: `[${sq.marks}]`,
              bold: true,
              font: 'Hind Siliguri',
              size: 20,
            }),
          ],
          indent: { left: 360 },
          spacing: { after: 40 },
        })
      );
    }
  }

  const resolvedAnswer =
    q.correctAnswer ||
    (q.subQuestions
      ?.filter((sq) => sq.correctAnswer)
      .map((sq) => `${sq.label}) ${sq.correctAnswer}`)
      .join(' | ') ||
      '');

  if (includeAnswerKey && (resolvedAnswer || q.markingScheme)) {
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `উত্তর / মার্কিং: ${resolvedAnswer} ${q.markingScheme ? `(${q.markingScheme})` : ''}`,
            bold: true,
            color: '047857',
            font: 'Hind Siliguri',
            size: 20,
          }),
        ],
        indent: { left: 360 },
        spacing: { after: 80 },
      })
    );
  }

  return paragraphs;
}

exportRouter.get('/:paperId/docx', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = db.read();
    const paper: QuestionPaper | undefined = state.papers.find(
      (p) => p.id === req.params.paperId || p.shareToken === req.params.paperId
    );
    if (!paper) {
      res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
      return;
    }

    const viewer = req.user;
    const isOwnerOrAdmin =
      viewer &&
      (viewer.id === paper.ownerId ||
        viewer.role === 'super_admin' ||
        viewer.role === 'admin');

    const isPublishedOffline =
      (paper.status === 'published' || paper.status === 'link_only') &&
      (paper.publishConfig.target === 'offline' || paper.publishConfig.target === 'both');

    if (!isOwnerOrAdmin && !isPublishedOffline) {
      res.status(403).json({ error: 'এই প্রশ্নপত্র ডাউনলোড করার অনুমতি নেই।' });
      return;
    }

    const isPromoFree = isFreeAccessPromoActive();
    if (!isOwnerOrAdmin && !isPromoFree && paper.publishConfig.accessType === 'paid') {
      const hasApprovedPayment =
        viewer &&
        state.payments.some(
          (pay) =>
            pay.userId === viewer.id &&
            pay.targetId === paper.id &&
            pay.status === 'approved'
        );
      if (!hasApprovedPayment) {
        res.status(402).json({ error: 'পেইড প্রশ্নপত্র ডাউনলোড করতে পেমেন্ট অনুমোদন প্রয়োজন।' });
        return;
      }
    }

    const includeAnswerKey =
      req.query.includeAnswerKey === 'true' &&
      (isOwnerOrAdmin || paper.publishConfig.showAnswerKey);

    const requestedSetId = typeof req.query.setId === 'string' ? req.query.setId : 'all';
    const targetSets =
      requestedSetId === 'all'
        ? paper.sets
        : paper.sets.filter((s) => s.id === requestedSetId);

    const ownerUser = state.users.find((u) => u.id === paper.ownerId);
    const applyMandatoryWatermark = !isPromoFree && (!ownerUser || ownerUser.tier === 'free');
    const limits = state.settings.freePlanLimits;
    const logoBuf = applyMandatoryWatermark ? loadMandatoryLogoBuffer() : null;

    const mandatoryBanner = `${limits.mandatoryWatermarkText} • ${limits.mandatoryWatermarkSite} • ${limits.mandatoryWatermarkPhone}`;
    const customWm = !applyMandatoryWatermark && paper.design.watermark.enabled
      ? paper.design.watermark
      : null;
    const wmPos = customWm?.position || 'center';
    const isTopCustom = Boolean(customWm && wmPos.startsWith('top'));
    const isBottomCustom = Boolean(customWm && wmPos.startsWith('bottom'));
    const isCenterCustom = Boolean(customWm && (wmPos === 'center' || wmPos === 'diagonal'));

    const sections = targetSets.map((setDef) => {
      const setQuestions = paper.questions.filter((q) => q.setId === setDef.id);
      const children: Array<Paragraph | Table> = [];

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: paper.design.institutionName || paper.metadata.institutionName,
              bold: true,
              size: 32,
              font: 'Hind Siliguri',
              color: '0F294A',
            }),
          ],
          spacing: { after: 60 },
        })
      );

      const subLine = [
        paper.design.institutionAddress,
        paper.design.teacherName ? `প্রস্তুতকারক: ${paper.design.teacherName}` : '',
        paper.design.contactMobile,
      ]
        .filter(Boolean)
        .join(' • ');

      if (subLine) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: subLine,
                size: 20,
                font: 'Hind Siliguri',
                color: '475569',
              }),
            ],
            spacing: { after: 80 },
          })
        );
      }

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: `${paper.metadata.title} — ${setDef.name}`,
              bold: true,
              size: 26,
              font: 'Hind Siliguri',
            }),
          ],
          spacing: { after: 60 },
        })
      );

      const lang = paper.metadata.language;
      const durationStr = formatDuration(
        paper.metadata.durationHours,
        paper.metadata.durationMinutes,
        lang
      );
      const totalMarksStr = formatNumberByLang(paper.metadata.totalMarks, lang);

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.NONE },
                    right: { style: BorderStyle.NONE },
                  },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `শ্রেণি: ${paper.metadata.className}  |  বিষয়: ${paper.metadata.subject} (${paper.metadata.subjectCode})`,
                          font: 'Hind Siliguri',
                          size: 20,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.NONE },
                    right: { style: BorderStyle.NONE },
                  },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new TextRun({
                          text: `সময়: ${durationStr}  |  পূর্ণমান: ${totalMarksStr}`,
                          bold: true,
                          font: 'Hind Siliguri',
                          size: 20,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );

      if (paper.metadata.instructions) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: `নির্দেশনা: ${paper.metadata.instructions}`,
                italics: true,
                font: 'Hind Siliguri',
                size: 20,
                color: '334155',
              }),
            ],
            spacing: { before: 100, after: 140 },
          })
        );
      }

      let lastSection = '';
      for (const q of setQuestions) {
        if (q.sectionTitle && q.sectionTitle !== lastSection) {
          lastSection = q.sectionTitle;
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: q.sectionTitle,
                  bold: true,
                  size: 24,
                  font: 'Hind Siliguri',
                  color: '0F294A',
                }),
              ],
              spacing: { before: 180, after: 80 },
            })
          );
        }
        children.push(...buildQuestionParagraphs(q, includeAnswerKey));

        if (q.tableData && q.tableData.length > 0) {
          children.push(
            new Table({
              width: { size: 95, type: WidthType.PERCENTAGE },
              rows: q.tableData.map(
                (row) =>
                  new TableRow({
                    children: row.map(
                      (cell) =>
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: cell, font: 'Hind Siliguri', size: 20 }),
                              ],
                            }),
                          ],
                        })
                    ),
                  })
              ),
            })
          );
        }
      }

      if (applyMandatoryWatermark || isCenterCustom) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 160, after: 80 },
            children: [
              ...(applyMandatoryWatermark && logoBuf
                ? [
                    new ImageRun({
                      type: 'png',
                      data: logoBuf,
                      transformation: { width: 32, height: 32 },
                    }),
                    new TextRun({ text: '  ', size: 18 }),
                  ]
                : []),
              new TextRun({
                text: applyMandatoryWatermark ? mandatoryBanner : customWm?.text || '',
                bold: true,
                size: 18,
                color: '94A3B8',
                font: 'Hind Siliguri',
              }),
            ],
          })
        );
      }

      const topHeaderText = applyMandatoryWatermark
        ? paper.design.headerText
        : isTopCustom
          ? customWm?.text || paper.design.headerText
          : paper.design.headerText;

      const bottomFooterWatermark = applyMandatoryWatermark
        ? `| ${mandatoryBanner}`
        : isBottomCustom && customWm?.text
          ? `| ${customWm.text}`
          : '';

      return {
        properties: {
          page: {
            size: {
              orientation:
                paper.design.orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin: {
              top: paper.design.marginTopMm * 56.7,
              right: paper.design.marginRightMm * 56.7,
              bottom: paper.design.marginBottomMm * 56.7,
              left: paper.design.marginLeftMm * 56.7,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment:
                  !applyMandatoryWatermark && wmPos === 'top_left'
                    ? AlignmentType.LEFT
                    : !applyMandatoryWatermark && wmPos === 'top_center'
                      ? AlignmentType.CENTER
                      : AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: topHeaderText,
                    size: 16,
                    color: '94A3B8',
                    font: 'Hind Siliguri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment:
                  !applyMandatoryWatermark && wmPos === 'bottom_left'
                    ? AlignmentType.LEFT
                    : !applyMandatoryWatermark && wmPos === 'bottom_right'
                      ? AlignmentType.RIGHT
                      : AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${paper.design.footerText || ''} ${bottomFooterWatermark}  `,
                    size: 16,
                    color: '64748B',
                    font: 'Hind Siliguri',
                  }),
                  ...(paper.design.showPageNumbers
                    ? [
                        new TextRun({ text: 'পৃষ্ঠা ', size: 16, font: 'Hind Siliguri', color: '64748B' }),
                        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                      ]
                    : []),
                ],
              }),
            ],
          }),
        },
        children,
      };
    });

    const doc = new Document({
      creator: 'JOGBIOG QUESTION STUDIO',
      title: paper.metadata.title,
      sections,
    });

    const buffer = await Packer.toBuffer(doc);
    db.write((draft) => {
      const target = draft.papers.find((p) => p.id === paper.id);
      if (target) target.downloadsCount += 1;
    });

    const safeFileName = `jogbiog-paper-${paper.id}-${requestedSetId}.docx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'DOCX তৈরি করতে সমস্যা হয়েছে।';
    res.status(500).json({ error: message });
  }
});
