import type { LocalText } from '../i18n/text';

export type ThreatSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM';

export interface SecurityThreat {
  code: string;
  severity: ThreatSeverity;
  path: string;
  title: LocalText;
  evidence: string;
}

export interface SecurityScanReport {
  safe: boolean;
  fileName: string;
  scannedBytes: number;
  scanMs: number;
  threats: SecurityThreat[];
}

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_NESTING_DEPTH = 18;
const MAX_COORD_ABS = 1_000_000; // 1,000 meters in mm
const MAX_VERTICES_PER_PIECE = 50_000;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface PatternRule {
  code: string;
  severity: ThreatSeverity;
  regex: RegExp;
  title: LocalText;
}

const STRING_RULES: PatternRule[] = [
  {
    code: 'XSS_SCRIPT_TAG',
    severity: 'CRITICAL',
    regex: /<\s*script\b|<\s*\/\s*script\s*>|<\s*iframe\b|<\s*object\b|<\s*embed\b/i,
    title: {
      vi: 'Phát hiện chèn mã độc XSS (<script> / <iframe>)',
      en: 'XSS script/iframe injection detected',
    },
  },
  {
    code: 'XSS_EVENT_HANDLER',
    severity: 'CRITICAL',
    regex: /\b(onerror|onload|onclick|onmouseover|onfocus|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/i,
    title: {
      vi: 'Phát hiện trình xử lý sự kiện độc hại / javascript URI',
      en: 'Malicious event handler or javascript: URI detected',
    },
  },
  {
    code: 'JS_EXECUTION_PAYLOAD',
    severity: 'HIGH',
    regex: /\b(eval\s*\(|Function\s*\(|document\.cookie|window\.location|localStorage\.getItem|fetch\s*\()/i,
    title: {
      vi: 'Phát hiện lệnh thực thi JavaScript / đánh cắp phiên',
      en: 'JavaScript execution or session-exfiltration payload detected',
    },
  },
  {
    code: 'CMD_INJECTION',
    severity: 'CRITICAL',
    regex: /(\$\([^)]+\)|`[^`]+`|\b(os\.system|subprocess|__import__|powershell|cmd\.exe|\/bin\/sh)\b|;\s*(rm|del|curl|wget|nc|bash|sh)\b)/i,
    title: {
      vi: 'Phát hiện mã tiêm lệnh hệ thống (Command Injection)',
      en: 'OS Command Injection payload detected',
    },
  },
  {
    code: 'PATH_TRAVERSAL',
    severity: 'HIGH',
    regex: /(\.\.[\\/]|file:\/\/\/|169\.254\.169\.254|\/etc\/passwd|C:\\Windows\\System32)/i,
    title: {
      vi: 'Phát hiện dò đường dẫn hệ thống (Path Traversal / SSRF)',
      en: 'Path traversal or internal SSRF probe detected',
    },
  },
  {
    code: 'CSV_FORMULA_INJECTION',
    severity: 'MEDIUM',
    regex: /^[=+\-@]\s*(CMD|HYPERLINK|IMPORTXML|WEBSERVICE)\b/i,
    title: {
      vi: 'Phát hiện công thức độc hại khi xuất báo cáo (Formula Injection)',
      en: 'Spreadsheet formula injection payload detected',
    },
  },
];

function snippet(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length > 72 ? `${clean.slice(0, 69)}…` : clean;
}

/**
 * Multi-layer static security scanner for uploaded garment JSON files.
 * Runs BEFORE the JSON enters the cutting-plan solver, CAD SVG renderer, or Web Worker.
 */
export function scanJsonSecurity(rawText: string, fileName: string): SecurityScanReport {
  const t0 = performance.now();
  const threats: SecurityThreat[] = [];
  const scannedBytes = new Blob([rawText]).size;

  // Layer 1: File size DoS guard
  if (scannedBytes > MAX_FILE_BYTES) {
    threats.push({
      code: 'DOS_FILE_TOO_LARGE',
      severity: 'HIGH',
      path: '$',
      title: {
        vi: 'Tệp vượt quá giới hạn an toàn 15 MB (nguy cơ tràn bộ nhớ DoS)',
        en: 'File exceeds 15 MB safety limit (DoS risk)',
      },
      evidence: `${(scannedBytes / (1024 * 1024)).toFixed(2)} MB`,
    });
  }

  // Layer 2: Raw-text prototype pollution check (catches "__proto__" even if JSON.parse collapses it)
  if (/"(__proto__|constructor|prototype)"\s*:/.test(rawText)) {
    const m = rawText.match(/"(__proto__|constructor|prototype)"\s*:/);
    threats.push({
      code: 'PROTOTYPE_POLLUTION',
      severity: 'CRITICAL',
      path: m?.[1] ?? '__proto__',
      title: {
        vi: 'Phát hiện tấn công Prototype Pollution (khóa nguy hiểm)',
        en: 'Prototype Pollution attack key detected',
      },
      evidence: m?.[0] ?? '"__proto__":',
    });
  }

  // Layer 3: Deep recursive AST walk over parsed JSON
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawText.replace(/^\uFEFF/, ''));
  } catch {
    for (const rule of STRING_RULES) {
      const m = rawText.match(rule.regex);
      if (m) {
        threats.push({
          code: rule.code,
          severity: rule.severity,
          path: 'raw',
          title: rule.title,
          evidence: snippet(m[0]),
        });
      }
    }
    return {
      safe: threats.length === 0,
      fileName,
      scannedBytes,
      scanMs: Math.max(0.1, performance.now() - t0),
      threats,
    };
  }

  const seenRulePath = new Set<string>();
  const addThreat = (t: SecurityThreat) => {
    const k = t.code === 'PROTOTYPE_POLLUTION' ? t.code : `${t.code}::${t.path}`;
    if (!seenRulePath.has(k) && threats.length < 12) {
      seenRulePath.add(k);
      threats.push(t);
    }
  };
  for (const existing of threats) {
    seenRulePath.add(existing.code === 'PROTOTYPE_POLLUTION' ? existing.code : `${existing.code}::${existing.path}`);
  }

  const scanString = (val: string, path: string) => {
    for (const rule of STRING_RULES) {
      if (rule.regex.test(val)) {
        addThreat({
          code: rule.code,
          severity: rule.severity,
          path,
          title: rule.title,
          evidence: snippet(val),
        });
      }
    }
  };

  let maxDepthExceeded = false;
  const walk = (node: unknown, path: string, depth: number) => {
    if (depth > MAX_NESTING_DEPTH) {
      if (!maxDepthExceeded) {
        maxDepthExceeded = true;
        addThreat({
          code: 'DOS_NESTING_DEPTH',
          severity: 'HIGH',
          path,
          title: {
            vi: 'Cấu trúc JSON lồng quá sâu (> 18 tầng, nguy cơ treo trình duyệt)',
            en: 'Excessive JSON nesting depth (> 18 levels, DoS risk)',
          },
          evidence: `depth = ${depth}`,
        });
      }
      return;
    }

    if (typeof node === 'string') {
      scanString(node, path);
      return;
    }

    if (typeof node === 'number') {
      if (!Number.isFinite(node) || Math.abs(node) > MAX_COORD_ABS) {
        addThreat({
          code: 'GEOMETRY_COORD_OVERFLOW',
          severity: 'MEDIUM',
          path,
          title: {
            vi: 'Tọa độ bất thường vượt biên an toàn (nguy cơ tràn số C++)',
            en: 'Abnormal coordinate value exceeding safe bounds',
          },
          evidence: String(node),
        });
      }
      return;
    }

    if (Array.isArray(node)) {
      if (path.endsWith('.vertices') && node.length > MAX_VERTICES_PER_PIECE) {
        addThreat({
          code: 'DOS_POLYGON_BOMB',
          severity: 'HIGH',
          path,
          title: {
            vi: 'Đa giác chứa quá nhiều đỉnh (> 50.000 đỉnh, nguy cơ treo lõi giải)',
            en: 'Polygon bomb detected (> 50,000 vertices)',
          },
          evidence: `${node.length} vertices`,
        });
        return;
      }
      for (let i = 0; i < node.length; i++) {
        const el = node[i];
        if (typeof el === 'number') {
          if (!Number.isFinite(el) || Math.abs(el) > MAX_COORD_ABS) {
            addThreat({
              code: 'GEOMETRY_COORD_OVERFLOW',
              severity: 'MEDIUM',
              path: `${path}[${i}]`,
              title: {
                vi: 'Tọa độ bất thường vượt biên an toàn',
                en: 'Abnormal coordinate value',
              },
              evidence: String(el),
            });
            break;
          }
        } else {
          walk(el, `${path}[${i}]`, depth + 1);
        }
      }
      return;
    }

    if (node && typeof node === 'object') {
      for (const key of Object.keys(node as Record<string, unknown>)) {
        if (DANGEROUS_KEYS.has(key)) {
          addThreat({
            code: 'PROTOTYPE_POLLUTION',
            severity: 'CRITICAL',
            path: `${path}.${key}`,
            title: {
              vi: 'Phát hiện khóa nguy hiểm Prototype Pollution',
              en: 'Prototype Pollution key detected',
            },
            evidence: key,
          });
        }
        scanString(key, `${path}[key:${key}]`);
        walk((node as Record<string, unknown>)[key], `${path}.${key}`, depth + 1);
      }
    }
  };

  walk(parsed, '$', 0);

  return {
    safe: threats.length === 0,
    fileName,
    scannedBytes,
    scanMs: Math.max(0.1, performance.now() - t0),
    threats,
  };
}
