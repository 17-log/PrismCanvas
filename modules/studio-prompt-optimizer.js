// Visual Department Prompt Optimizer, Reference Role Manager & Director Controls
// Default API preset: DeepSeek (OpenAI-compatible), with zero-API local structured fallback.

export const STUDIO_OPTIMIZER_STORAGE_KEY = 'prismCanvasOptimizerSettings';

export const DEFAULT_OPTIMIZER_SETTINGS = Object.freeze({
  providerPreset: 'gemini-flash',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  model: 'gemini-3-flash-preview',
  apiKey: '',
  preferredCustomProviderId: '',
  outputLang: 'zh',
  tabAutocomplete: true,
  tabMode: 'rewrite',
  autoStage: true,
  composerHeight: 0,
  customDirectorOptions: []
});

export const STUDIO_FLASH_MODELS = Object.freeze([
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (最新极速 · 推荐)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (稳定极速)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest (官方最新别名)' },
  { id: 'deepseek-chat', label: 'DeepSeek V3 Chat' },
  { id: 'gpt-4o-mini', label: 'GPT-4o mini' }
]);

export function normalizeStudioEndpointUrl(rawEndpoint = '') {
  const fallback = DEFAULT_OPTIMIZER_SETTINGS.endpoint;
  const trimmed = String(rawEndpoint || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath) {
      if (parsed.hostname === 'generativelanguage.googleapis.com') {
        parsed.pathname = '/v1beta/openai/chat/completions';
      } else if (parsed.hostname === 'api.deepseek.com') {
        parsed.pathname = '/chat/completions';
      } else {
        parsed.pathname = '/v1/chat/completions';
      }
    } else if (cleanPath.endsWith('/chat/completions')) {
      parsed.pathname = cleanPath;
    } else {
      parsed.pathname = `${cleanPath}/chat/completions`;
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export const DEEPSEEK_MODELS = Object.freeze([
  { id: 'deepseek-chat', label: 'DeepSeek V3 (快速 · 推荐)' },
  { id: 'deepseek-reasoner', label: 'DeepSeek R1 (深度推理)' }
]);

export const REFERENCE_ROLES = Object.freeze([
  {
    id: 'none',
    shortLabel: '角色',
    label: '默认（自动）',
    tone: 'neutral',
    instruction: ''
  },
  {
    id: 'subject',
    shortLabel: '主体',
    label: '主体锁定',
    tone: 'gold',
    instruction: '产品主体基准：严格保持外形轮廓、零部件数量、比例、材质与原始细节不变，禁止自行改形或增删结构'
  },
  {
    id: 'scene',
    shortLabel: '场景',
    label: '场景参考',
    tone: 'blue',
    instruction: '仅参考环境空间、陈设道具与背景氛围，不得覆盖产品主体外观'
  },
  {
    id: 'lighting',
    shortLabel: '光影',
    label: '光影风格',
    tone: 'amber',
    instruction: '仅参考光线方向、色温、明暗对比与整体摄影影调'
  },
  {
    id: 'material',
    shortLabel: '材质',
    label: '材质色卡',
    tone: 'emerald',
    instruction: '仅参考目标表面材质质感、木纹/金属光泽与配色方向'
  },
  {
    id: 'layout',
    shortLabel: '排版',
    label: '构图排版',
    tone: 'purple',
    instruction: '仅参考镜头机位、主体占比、留白与画面版式结构'
  }
]);

export const REFERENCE_ROLE_MAP = Object.freeze(
  Object.fromEntries(REFERENCE_ROLES.map((role) => [role.id, role]))
);

export const DIRECTOR_GROUPS = Object.freeze([
  {
    id: 'frame',
    label: '画幅构图',
    multi: false,
    options: [
      { id: 'ratio_1_1', label: '1:1 主图', promptZh: '1:1 正方形电商主图构图，主体居中突出且四周保留适度呼吸留白', promptEn: '1:1 square e-commerce hero composition, centered product with balanced breathing room' },
      { id: 'ratio_3_4', label: '3:4 详情页', promptZh: '3:4 竖版详情页商业构图，主体层次清晰，上方或下方预留自然排版空间', promptEn: '3:4 vertical product detail page composition, clean hierarchy with subtle copy space' },
      { id: 'ratio_16_9', label: '16:9 横幅', promptZh: '16:9 宽屏横幅商业构图，主次分明、留白克制，适合官网/店铺Banner', promptEn: '16:9 widescreen banner commercial composition, clean asymmetric negative space' },
      { id: 'ratio_9_16', label: '9:16 竖屏', promptZh: '9:16 竖屏短视频封面/海报构图，主体视觉聚焦', promptEn: '9:16 vertical full-bleed mobile showcase framing, crisp focal subject' },
      { id: 'white_studio', label: '纯白底棚拍', promptZh: '干净纯白无缝商业影棚背景（#FFFFFF），底部保留柔和真实的自然接地接触阴影，无多余杂物', promptEn: 'clean pure white seamless studio backdrop (#FFFFFF) with subtle natural contact shadow beneath the product, zero clutter' },
      { id: 'macro_detail', label: '细节微距', promptZh: '商业微距特写视角，浅景深清晰呈现产品核心工艺、材质纹理与装配细节', promptEn: 'commercial macro close-up shot with shallow depth of field showcasing crisp craftsmanship and surface texture' }
    ]
  },
  {
    id: 'lighting',
    label: '光影氛围',
    multi: false,
    options: [
      { id: 'softbox', label: '棚拍柔光箱', promptZh: '专业影棚大型柔光箱主光配合柔和轮廓补光，高光过渡细腻、材质还原真实', promptEn: 'professional studio softbox key light with gentle rim fill, smooth highlight roll-off and true material fidelity' },
      { id: 'window_light', label: '自然窗光', promptZh: '侧逆向柔和自然窗光，真实室内明暗层次与柔和投影，呈现高质感实拍感', promptEn: 'soft directional natural window daylight, authentic indoor shadows and realistic studio-grade editorial look' },
      { id: 'warm_lifestyle', label: '暖调实景', promptZh: '温暖自然的真实生活场景光线，木质与环境材质真实接地，克制不浮夸', promptEn: 'warm natural lifestyle environment lighting, grounded real-world textures and restrained editorial warmth' },
      { id: 'metal_control', label: '金属控反光', promptZh: '针对金属/镀铬件使用柔光旗板精准控光，渐变金属高光干净利落，避免杂乱环境倒影', promptEn: 'controlled gradient specular highlights on metallic and chrome surfaces using diffused studio scrims, avoiding messy reflections' },
      { id: 'cinematic_dark', label: '暗调高级质感', promptZh: '深色低饱和高级影调，精准侧轮廓光勾勒产品立体结构与表面质感', promptEn: 'moody low-key luxury lighting with crisp rim light sculpting product silhouette and surface texture' }
    ]
  },
  {
    id: 'guard',
    label: '防崩约束',
    multi: true,
    options: [
      { id: 'lock_structure', label: '锁死结构比例', promptZh: '严格保持参考图产品原有几何外形、部件数量、装配位置与比例不变，严禁变形或擅自修改结构', promptEn: 'strictly preserve the reference product geometry, part counts, proportions, and structural details without deformation' },
      { id: 'keep_text', label: '保留Logo文字', promptZh: '产品原有 Logo、标识、刻度与印刷文字须保持完整清晰、位置准确，禁止乱码或错拼', promptEn: 'preserve original product logos, markings, and printed text sharply and accurately with zero gibberish' },
      { id: 'contact_shadow', label: '真实接地阴影', promptZh: '产品与承载面之间必须具备符合物理光照方向的真实接触阴影与微弱环境反射，禁止悬浮贴图感', promptEn: 'grounded physical contact shadow and subtle ambient occlusion matching the light direction, no floating cutout look' },
      { id: 'no_ai_glaze', label: '去AI塑料感', promptZh: '真实相机光学实拍质感，自然微噪点与真实表面纹理，禁止过度磨皮、油腻塑料光泽或浮夸光斑特效', promptEn: 'authentic camera photography realism with natural micro-texture, avoiding glossy plastic AI sheen or artificial lens flares' }
    ]
  }
]);

const DIRECTOR_OPTION_MAP = new Map();
for (const group of DIRECTOR_GROUPS) {
  for (const opt of group.options) {
    DIRECTOR_OPTION_MAP.set(opt.id, { ...opt, groupId: group.id, isCustom: false });
  }
}

let cachedCustomDirectorOptions = [];

export function normalizeCustomDirectorOptions(rawList) {
  if (!Array.isArray(rawList)) return [];
  const validGroups = new Set(['custom', 'frame', 'lighting', 'guard']);
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    const label = String(item.label || '').trim().slice(0, 28);
    const promptZh = String(item.promptZh || item.prompt || label).trim().slice(0, 320);
    const promptEn = String(item.promptEn || promptZh).trim().slice(0, 360);
    const groupId = validGroups.has(item.groupId) ? item.groupId : 'custom';
    if (!id || !label || !promptZh || seen.has(id) || DIRECTOR_OPTION_MAP.has(id)) continue;
    seen.add(id);
    out.push({ id, groupId, label, promptZh, promptEn, isCustom: true });
  }
  return out;
}

export function setRuntimeCustomDirectorOptions(list) {
  cachedCustomDirectorOptions = normalizeCustomDirectorOptions(list);
  return cachedCustomDirectorOptions;
}

export function getRuntimeCustomDirectorOptions() {
  return cachedCustomDirectorOptions;
}

function resolveDirectorOption(id, customOptions = null) {
  if (!id) return null;
  if (DIRECTOR_OPTION_MAP.has(id)) return DIRECTOR_OPTION_MAP.get(id);
  const pool = customOptions ? normalizeCustomDirectorOptions(customOptions) : cachedCustomDirectorOptions;
  return pool.find((item) => item.id === id) || null;
}

export function createEmptyDirectorState() {
  return {
    frame: null,
    lighting: null,
    guard: [],
    custom: []
  };
}

export function countDirectorSelections(directorState, customOptions = null) {
  if (!directorState) return 0;
  return getSelectedDirectorOptions(directorState, customOptions).length;
}

export function getSelectedDirectorOptions(directorState, customOptions = null) {
  const list = [];
  const frameOpt = resolveDirectorOption(directorState?.frame, customOptions);
  if (frameOpt) list.push(frameOpt);
  const lightOpt = resolveDirectorOption(directorState?.lighting, customOptions);
  if (lightOpt) list.push(lightOpt);
  for (const id of directorState?.guard || []) {
    const opt = resolveDirectorOption(id, customOptions);
    if (opt) list.push(opt);
  }
  for (const id of directorState?.custom || []) {
    const opt = resolveDirectorOption(id, customOptions);
    if (opt) list.push(opt);
  }
  return list;
}

export function getDirectorSummaryLabels(directorState, customOptions = null) {
  return getSelectedDirectorOptions(directorState, customOptions).map((opt) => opt.label);
}

export function getImageRoleLines(attachments, lang = 'zh') {
  const images = (attachments || []).filter((att) => att && att.kind !== 'document');
  const lines = [];
  images.forEach((img, index) => {
    const role = REFERENCE_ROLE_MAP[img.role || 'none'];
    const pos = index + 1;
    const hasAnnotation = Boolean(img.annotated);
    const ratioNote = img.paddedRatio && img.paddedRatio !== 'orig' ? img.paddedRatio : '';
    const extraParts = [];
    if (hasAnnotation) {
      extraParts.push(lang === 'en'
        ? 'red brush/box markings indicate the exact region to modify; remove the red markings in the final render'
        : '图中红色画笔/红框仅用于标示需修改区域，成图中必须去除红线本身');
    }
    if (ratioNote) {
      extraParts.push(lang === 'en'
        ? `canvas pre-padded to ${ratioNote} target aspect ratio`
        : `已按 ${ratioNote} 目标画幅垫底`);
    }
    if ((role && role.id !== 'none') || extraParts.length > 0) {
      const roleDesc = role && role.id !== 'none'
        ? (lang === 'en' ? getEnglishRoleInstruction(role.id) : `${role.label}（${role.instruction}）`)
        : (lang === 'en' ? 'Reference image' : '参考图');
      const suffix = extraParts.length ? (lang === 'en' ? `; ${extraParts.join('; ')}` : `；${extraParts.join('；')}`) : '';
      lines.push(lang === 'en' ? `Image ${pos} (${img.name}): ${roleDesc}${suffix}` : `图${pos}（${img.name}）：${roleDesc}${suffix}`);
    }
  });
  return lines;
}

function getEnglishRoleInstruction(roleId) {
  switch (roleId) {
    case 'subject':
      return 'Authoritative product subject — strictly preserve exact silhouette, proportions, part counts, and hardware details without alteration';
    case 'scene':
      return 'Scene & environment reference only — borrow setting and props without altering the product subject';
    case 'lighting':
      return 'Lighting & mood reference only — match light direction, color temperature, and tonal mood';
    case 'material':
      return 'Material & color swatch reference only — match surface texture, finish, and color palette';
    case 'layout':
      return 'Composition & layout reference only — match framing, camera angle, and visual spacing';
    default:
      return 'Reference image';
  }
}

export function detectStrictConsistencyRisk(draft = '', attachments = [], directorState = null) {
  const text = String(draft || '');
  const strictBgChange = /(只换背景|仅换背景|纯换背景|不要改变产品|绝对不要变形|100%\s*不变|一模一样|完全不能变|严禁改变产品)/i.test(text);
  const hasWhiteBg = directorState?.frame === 'white_studio';
  const hasSubjectLock = (attachments || []).some((a) => a?.role === 'subject');
  if (strictBgChange && (hasWhiteBg || /白底|纯色底|透明底/.test(text))) {
    return '提醒：对于「纯白底/纯色底且要求像素级 0 变形」的电商图，纯生图模型仍可能有轻微结构漂移；出图后建议在「对比图」中 2 倍放大核对细节，或用「先出空场景底图 + PS 叠原产品层」确保 100% 不变形。';
  }
  if (strictBgChange && hasSubjectLock) {
    return '提示：已自动加入「主体锁定」与防变形约束；发图后建议用顶栏「对比图」的 2.2x 同步放大功能重点核对弦钮、Logo、文字与边缘结构。';
  }
  return '';
}

export function hasActivePromptModifiers(attachments = [], directorState = null) {
  const hasRolesOrEdits = (attachments || []).some(
    (att) => att && att.kind !== 'document' && ((att.role && att.role !== 'none') || att.annotated)
  );
  return hasRolesOrEdits || countDirectorSelections(directorState) > 0;
}

/**
 * Cleanly enriches a direct-sent prompt ONLY when the user explicitly set
 * reference roles, red annotations, or Visual Director chips.
 */
export function compileDirectSendPrompt(rawText, attachments = [], directorState = null) {
  const base = String(rawText || '').trim();
  const roleLines = getImageRoleLines(attachments, 'zh');
  const selectedOpts = getSelectedDirectorOptions(directorState);
  if (!roleLines.length && !selectedOpts.length) {
    return rawText;
  }

  const sections = [];
  if (roleLines.length && !base.includes('【参考图分工】')) {
    sections.push(`【参考图分工】\n${roleLines.map((l) => `- ${l}`).join('\n')}`);
  }
  if (base) {
    sections.push(base);
  }
  if (selectedOpts.length && !base.includes('【画面与质感要求】')) {
    const reqs = selectedOpts.map((opt) => opt.promptZh).join('；');
    sections.push(`【画面与质感要求】${reqs}。`);
  }
  return sections.join('\n\n');
}

/**
 * Offline zero-API structured visual prompt compiler (both single and 3-variant A/B/C).
 */
export function compilePromptLocally({ draft = '', attachments = [], directorState = null, mode = 'single', outputLang = 'zh' }) {
  const cleanDraft = String(draft || '').trim();
  const lang = outputLang === 'en' ? 'en' : 'zh';
  const roleLines = getImageRoleLines(attachments, lang);
  const selectedOpts = getSelectedDirectorOptions(directorState);
  const warning = detectStrictConsistencyRisk(cleanDraft, attachments, directorState);

  const frameOpt = resolveDirectorOption(directorState?.frame);
  const lightOpt = resolveDirectorOption(directorState?.lighting);
  const guardOpts = selectedOpts.filter((o) => o.groupId === 'guard');
  const customOpts = selectedOpts.filter((o) => o.groupId === 'custom');
  const hasFrame = Boolean(frameOpt);
  const hasLighting = Boolean(lightOpt);
  const hasGuard = guardOpts.length > 0;

  if (mode === 'variants') {
    const core = cleanDraft || (lang === 'en' ? 'Commercial product photograph of the reference item' : '参考图产品的商业实拍视觉图');
    const rolePrefix = roleLines.length
      ? (lang === 'en'
          ? `Reference roles:\n${roleLines.map((l) => `- ${l}`).join('\n')}\n\n`
          : `【参考图分工】\n${roleLines.map((l) => `- ${l}`).join('\n')}\n\n`)
      : '';
    const extraGuard = hasGuard
      ? guardOpts.map((o) => (lang === 'en' ? o.promptEn : o.promptZh)).join(lang === 'en' ? '; ' : '；')
      : (lang === 'en'
          ? 'Strictly preserve product geometry, proportions, and logo/text details; authentic contact shadows; zero plastic AI sheen.'
          : '严格保持产品主体外形比例与细节文字不变，真实接触阴影，拒绝过度磨皮或塑料感。');
    const customSuffix = customOpts.length
      ? (lang === 'en'
          ? ` ${customOpts.map((o) => o.promptEn).join('; ')}.`
          : ` ${customOpts.map((o) => o.promptZh).join('；')}。`)
      : '';
    const frameText = hasFrame
      ? (lang === 'en' ? frameOpt.promptEn : frameOpt.promptZh)
      : (lang === 'en' ? 'Balanced commercial framing with clean negative space' : '均衡商业构图，主体突出且四周留白克制');

    const variants = lang === 'en'
      ? [
          {
            title: '方案 A · 商业棚拍写实',
            tag: '稳妥主图',
            prompt: `${rolePrefix}${core}. Clean commercial studio photography on a refined matte neutral backdrop. Large diffused overhead softbox key light with gentle rim accents to define edges and authentic material finish. ${frameText}. ${extraGuard}${customSuffix}`
          },
          {
            title: '方案 B · 自然生活实景',
            tag: '场景种草',
            prompt: `${rolePrefix}${core}. Grounded real-world editorial lifestyle setting with tactile natural wood/stone surfaces and restrained minimal props. Soft directional morning window daylight casting organic shadows. ${frameText}. ${extraGuard}${customSuffix}`
          },
          {
            title: '方案 C · 质感大片特写',
            tag: '高级氛围',
            prompt: `${rolePrefix}${core}. Low-key premium editorial studio atmosphere with dramatic directional side-rim lighting that highlights surface grain, metallic gleam, and structural depth. Subtle shallow depth of field. ${frameText}. ${extraGuard}${customSuffix}`
          }
        ]
      : [
          {
            title: '方案 A · 商业棚拍写实',
            tag: '稳妥主图',
            prompt: `${rolePrefix}${core}。\n画面采用专业商业影棚实拍风格，搭配干净克制的低饱和哑光背景；大型柔光箱主光配合细腻轮廓补光，清晰还原材质质感与层次。${frameText}。${extraGuard}${customSuffix}`
          },
          {
            title: '方案 B · 自然生活实景',
            tag: '场景种草',
            prompt: `${rolePrefix}${core}。\n置于真实自然的商业生活空间中，搭配温润木质/石材台面与少量克制环境道具；侧向柔和自然窗光照射，在接触面形成真实通透的投影与自然反射。${frameText}。${extraGuard}${customSuffix}`
          },
          {
            title: '方案 C · 质感大片特写',
            tag: '高级氛围',
            prompt: `${rolePrefix}${core}。\n采用高级暗调商业大片影调，使用精准侧轮廓光与控光旗板雕琢产品立体结构、表面纹理与金属/材质光泽；浅景深突出主体工艺细节。${frameText}。${extraGuard}${customSuffix}`
          }
        ];
    return {
      source: 'local',
      mode: 'variants',
      variants,
      warning
    };
  }

  // Single structured prompt
  const parts = [];
  if (roleLines.length) {
    parts.push(lang === 'en'
      ? `Reference Roles:\n${roleLines.map((l) => `- ${l}`).join('\n')}`
      : `【参考图分工】\n${roleLines.map((l) => `- ${l}`).join('\n')}`);
  }
  if (cleanDraft) {
    parts.push(lang === 'en' ? `Core Brief: ${cleanDraft}` : `【画面主体与核心需求】\n${cleanDraft}`);
  }
  const photoLines = [];
  if (hasFrame) {
    photoLines.push(lang === 'en' ? frameOpt.promptEn : frameOpt.promptZh);
  }
  if (hasLighting) {
    photoLines.push(lang === 'en' ? lightOpt.promptEn : lightOpt.promptZh);
  } else {
    photoLines.push(lang === 'en'
      ? 'Natural commercial lighting with crisp material texture and grounded contact shadows'
      : '真实商业摄影布光，材质纹理清晰自然，具备符合物理光照方向的真实接地阴影');
  }
  for (const opt of customOpts) {
    photoLines.push(lang === 'en' ? opt.promptEn : opt.promptZh);
  }
  parts.push(lang === 'en' ? `Photography & Lighting: ${photoLines.join('; ')}.` : `【构图与光影质感】\n${photoLines.join('；')}。`);

  const guardLines = hasGuard
    ? guardOpts.map((o) => (lang === 'en' ? o.promptEn : o.promptZh))
    : [lang === 'en'
        ? 'Strictly preserve reference product proportions, details, and markings; avoid distorted geometry, extra artifacts, or plastic AI gloss'
        : '严格保持产品原有几何结构、比例与细节文字不变；禁止变形、多余杂物、错误拼写或过度油腻的 AI 塑料滤镜感'];
  parts.push(lang === 'en' ? `Constraints: ${guardLines.join('; ')}.` : `【保形与禁止项】\n${guardLines.join('；')}。`);

  return {
    source: 'local',
    mode: 'single',
    prompt: parts.join('\n\n'),
    checklist: ['已结构化主体/光影/约束', '已清理空洞咒语词'],
    warning
  };
}

function buildDeepSeekMessages({ draft, attachments, directorState, mode, outputLang }) {
  const langLabel = outputLang === 'en' ? 'English (natural, vivid, high-taste image generation prompt)' : '简体中文（自然流畅、精准具体的生图指令）';
  const roleLines = getImageRoleLines(attachments, 'zh');
  const imageCount = (attachments || []).filter((a) => a && a.kind !== 'document').length;
  const directorOptions = getSelectedDirectorOptions(directorState);
  const directorText = directorOptions.length
    ? directorOptions.map((o) => `${o.label}（${o.promptZh}）`).join('\n- ')
    : '未额外指定，请完全贴合用户创作题材补充最匹配的画面细节、光线与构图';

  const systemPrompt = [
    '你是顶级 AI 视觉艺术与摄影提示词总监，专门为 ChatGPT (gpt-image) 与 Google Gemini 撰写高质量、极富美感与准确度的生图/改图提示词。',
    '核心原则：',
    '1. 首先精准识别用户的真实创作题材（如：动物萌宠、人物肖像、艺术插画、概念场景、海报视觉，或带参考图的电商产品摄影/局部改图），绝不套用与题材无关的死板模板（例如用户画小猫或风景时，严禁硬塞“电商柔光箱/保留Logo”等无关套话）！',
    '2. 现代对话生图模型擅长理解清晰具体的自然语言导演描述，严禁堆砌“8k, masterpiece, best quality, trending on artstation”等过时无效词。',
    '3. 根据题材自然展开：主体神态/动作/材质纹理、契合意境的环境与氛围、具体光线质感与光影层次、镜头景深与构图比例。',
    '4. 仅当上传了参考图或涉及产品精修时，明确交代每张图（图1/图2…）的角色分工与结构保形约束；若有红色画笔/红框标注，明确指示“仅修改红线标示区域并在成图中完全去除红线本身”。',
    '5. 若需在画面中生成特定文字，用英文直引号 "..." 原样包裹。篇幅精炼高密度（每条 90–220 字中文或 60–130 词英文），直接可发送出图。'
  ].join('\n');

  const userParts = [
    `目标输出语言：${langLabel}`,
    imageCount > 0
      ? `参考图数量：${imageCount} 张\n${roleLines.length ? `参考图角色与标注：\n- ${roleLines.join('\n- ')}` : '参考图角色：未单独标注（默认参考图1主体特征）'}`
      : '参考图：无（纯文生图创作）',
    directorOptions.length ? `已选导演参数：\n- ${directorText}` : '已选导演参数：无',
    `用户原始需求：\n${String(draft || '').trim() || '（已上传参考图，请生成高质量视觉呈现方案）'}`
  ];

  if (mode === 'variants') {
    userParts.push(
      '请输出严格合法的 JSON 对象（不要输出 JSON 以外的解释），结构如下：\n' +
      '{"variants":[\n' +
      '  {"title":"方案 A · 简短中文名（6-10字）","tag":"2-4字标签","prompt":"完整可直接发送给生图模型的提示词"},\n' +
      '  {"title":"方案 B · 简短中文名","tag":"2-4字标签","prompt":"第二个明显不同布光/场景方向的完整提示词"},\n' +
      '  {"title":"方案 C · 简短中文名","tag":"2-4字标签","prompt":"第三个差异化高级质感方向的完整提示词"}\n' +
      '],"warning":"如有严保形/多图冲突风险给一句简短提醒，无则空字符串"}'
    );
  } else {
    userParts.push(
      '请输出严格合法的 JSON 对象（不要输出 JSON 以外的解释），结构如下：\n' +
      '{"prompt":"优化后完整可直接发送给生图模型的提示词","checklist":["本次重点补强点1（8字内）","补强点2","补强点3"],"warning":"如有严保形/多图冲突风险给一句简短提醒，无则空字符串"}'
    );
  }

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userParts.join('\n\n') }
  ];
}

function parseJsonFromLlmOutput(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Strip markdown code fence or extract outermost JSON object
  }
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {
      // fall through
    }
  }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch {
      return null;
    }
  }
  return null;
}

export async function loadOptimizerSettings() {
  try {
    const stored = await chrome.storage.local.get(STUDIO_OPTIMIZER_STORAGE_KEY);
    const saved = stored?.[STUDIO_OPTIMIZER_STORAGE_KEY] || {};
    const merged = {
      ...DEFAULT_OPTIMIZER_SETTINGS,
      ...saved,
      customDirectorOptions: normalizeCustomDirectorOptions(saved.customDirectorOptions)
    };
    setRuntimeCustomDirectorOptions(merged.customDirectorOptions);
    return merged;
  } catch {
    return { ...DEFAULT_OPTIMIZER_SETTINGS };
  }
}

export async function saveOptimizerSettings(partial) {
  const current = await loadOptimizerSettings();
  const next = {
    ...current,
    ...partial
  };
  next.customDirectorOptions = normalizeCustomDirectorOptions(next.customDirectorOptions);
  setRuntimeCustomDirectorOptions(next.customDirectorOptions);
  await chrome.storage.local.set({ [STUDIO_OPTIMIZER_STORAGE_KEY]: next });
  return next;
}

export async function optimizePromptWithDeepSeek({
  draft = '',
  attachments = [],
  directorState = null,
  mode = 'single',
  outputLang = 'zh',
  settings = null
}) {
  const cfg = settings || (await loadOptimizerSettings());
  const localWarning = detectStrictConsistencyRisk(draft, attachments, directorState);

  if (!cfg.apiKey || !cfg.apiKey.trim()) {
    const missingErr = new Error('请先配置 AI 模型 API Key（默认支持最新 Gemini Flash），以使用真实大模型优化提示词');
    missingErr.code = 'NEEDS_API_KEY';
    throw missingErr;
  }

  const messages = buildDeepSeekMessages({ draft, attachments, directorState, mode, outputLang });
  const response = await chrome.runtime.sendMessage({
    action: 'studioOptimizePrompt',
    payload: {
      endpoint: normalizeStudioEndpointUrl(cfg.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint),
      model: cfg.model || DEFAULT_OPTIMIZER_SETTINGS.model,
      apiKey: cfg.apiKey.trim(),
      messages,
      jsonMode: true,
      temperature: mode === 'variants' ? 0.78 : 0.55
    }
  });

  if (!response?.success) {
    throw new Error(response?.error || 'DeepSeek 优化请求失败');
  }

  const parsed = parseJsonFromLlmOutput(response.content);
  if (mode === 'variants') {
    const variants = Array.isArray(parsed?.variants)
      ? parsed.variants
          .filter((item) => item && typeof item.prompt === 'string' && item.prompt.trim())
          .slice(0, 3)
          .map((item, idx) => ({
            title: String(item.title || `方案 ${String.fromCharCode(65 + idx)}`).trim(),
            tag: String(item.tag || '方向').trim(),
            prompt: item.prompt.trim()
          }))
      : [];
    if (variants.length === 0) {
      throw new Error('模型返回格式异常，请重试或切换模型');
    }
    return {
      source: 'deepseek',
      model: response.model || cfg.model,
      mode: 'variants',
      variants,
      warning: parsed?.warning || localWarning
    };
  }

  const promptText = typeof parsed?.prompt === 'string' && parsed.prompt.trim()
    ? parsed.prompt.trim()
    : String(response.content || '').trim();
  return {
    source: 'deepseek',
    model: response.model || cfg.model,
    mode: 'single',
    prompt: promptText,
    checklist: Array.isArray(parsed?.checklist) ? parsed.checklist.filter(Boolean).slice(0, 4) : [],
    warning: parsed?.warning || localWarning
  };
}

// ===== Real-time Inline Tab Autocomplete (Ghost-Text Continuation) =====

function isDraftMostlyEnglish(text) {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.match(/[a-zA-Z]/g) || []).length;
  return latin > 6 && cjk === 0;
}

const INCOMPLETE_HANGING_PREFIX_RE = /^(?:画|画一|画一只|画一个|画一张|画一幅|画个|生成|生成一|生成一张|生成一幅|把|把这|把这个|把图|来一|来一张|做一|做一个|帮我|帮我画|请画|绘制)$/i;

export function shouldTriggerRealtimeAutocomplete(draft = '', { hasContext = false, manualTab = false } = {}) {
  const text = String(draft || '');
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.includes('【参考图分工】') || trimmed.includes('【保形与禁止项】') || trimmed.length > 260) {
    return false;
  }
  if (manualTab) {
    return trimmed.length >= 2;
  }
  // Never nag mid-word while user only typed "画一只" / "把这" before naming the subject!
  if (INCOMPLETE_HANGING_PREFIX_RE.test(trimmed)) {
    return false;
  }
  const cjkCount = (trimmed.match(/[\u4e00-\u9fff]/g) || []).length;
  if (hasContext && cjkCount >= 2) return true;
  if (cjkCount >= 4) return true;
  return trimmed.replace(/\s+/g, '').length >= (hasContext ? 5 : 8);
}

function sanitizeContinuationSuffix(rawDraft, rawSuffix, isEn) {
  const draft = String(rawDraft || '');
  let suffix = String(rawSuffix || '').replace(/\r\n/g, '\n').trim();
  if (!suffix) return '';

  // Strip surrounding quotes / markdown code fences / assistant preambles
  suffix = suffix
    .replace(/^```[\w-]*\s*|\s*```$/g, '')
    .replace(/^(?:续写|补全|建议|提示词|Continuation|Completion)[:：]\s*/i, '')
    .replace(/^["'“”「」]+|["'“”「」]+$/g, '')
    .replace(/\n+/g, isEn ? ' ' : '，')
    .trim();
  if (!suffix) return '';

  // Remove duplicated draft prefix if model echoed the full prompt or tail overlap
  const draftTrimEnd = draft.trimEnd();
  if (draftTrimEnd && suffix.toLowerCase().startsWith(draftTrimEnd.toLowerCase())) {
    suffix = suffix.slice(draftTrimEnd.length).trimStart();
  } else if (draftTrimEnd.length >= 2) {
    const maxOverlap = Math.min(draftTrimEnd.length, suffix.length, 40);
    for (let len = maxOverlap; len >= 2; len -= 1) {
      if (draftTrimEnd.slice(-len).toLowerCase() === suffix.slice(0, len).toLowerCase()) {
        suffix = suffix.slice(len);
        break;
      }
    }
  }
  if (!suffix.trim()) return '';

  // Clean connector punctuation between draft end and suffix start
  const draftEndsPunct = /[，,。.;；:：!！?？、\n\s]$/.test(draft);
  const suffixStartsPunct = /^[，,。.;；:：!！?？、\s]/.test(suffix);
  if (draftEndsPunct && /^[，,、]/.test(suffix)) {
    suffix = suffix.replace(/^[，,、]+\s*/, '');
  } else if (!draftEndsPunct && !suffixStartsPunct) {
    suffix = (isEn ? ', ' : '，') + suffix;
  } else if (isEn && /[,;.]$/.test(draft) && !/^\s/.test(suffix)) {
    suffix = ' ' + suffix;
  }

  // Keep ghost suffix crisp so it feels snappy to Tab-accept
  if (suffix.length > 160) {
    const cut = suffix.slice(0, 160);
    const lastSep = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('。'), cut.lastIndexOf(', '), cut.lastIndexOf('. '));
    suffix = lastSep > 40 ? cut.slice(0, lastSep) : cut;
  }
  return suffix;
}

/**
 * Zero-API local contextual continuation for instant Tab ghost-text completion.
 */
export function completePromptLocally({ draft = '', attachments = [], directorState = null, outputLang = 'auto' } = {}) {
  const raw = String(draft || '');
  if (!shouldTriggerRealtimeAutocomplete(raw)) {
    return { suffix: '', source: 'local' };
  }
  const isEn = outputLang === 'en' || (outputLang !== 'zh' && isDraftMostlyEnglish(raw));
  const lower = raw.toLowerCase();
  const images = (attachments || []).filter((att) => att && att.kind !== 'document');
  const hasImages = images.length > 0;
  const hasAnnotation = images.some((img) => Boolean(img.annotated));
  const hasSubjectRole = images.some((img) => img.role === 'subject');

  const hasLighting = /(光|棚拍|柔光|窗光|暗调|逆光|轮廓光|反光|影调|light|softbox|studio|daylight|shadow|rim)/i.test(raw);
  const hasShadow = /(阴影|投影|倒影|接地|contact shadow|shadow|reflection)/i.test(raw);
  const hasGuard = /(不变|保形|锁死|禁止变形|不要变形|结构|比例|logo|文字|preserve|keep.*unchanged|no deformation|proportions)/i.test(raw);
  const hasStyle = /(实拍|摄影|质感|景深|塑料感|商业|主图|详情页|photoreal|editorial|commercial|depth of field)/i.test(raw);

  // If the user already wrote a fairly thorough prompt covering lighting + guardrails + shadows, stay quiet
  if (raw.trim().length >= 90 && hasLighting && hasGuard && hasShadow) {
    return { suffix: '', source: 'local' };
  }

  const pieces = [];

  // 1) Respect explicit red-pen annotations first
  if (hasAnnotation && !/(红线|红框|标注|red mark|red box)/i.test(raw)) {
    pieces.push(isEn
      ? 'modify only the red-marked area and remove the red markings cleanly in the final render'
      : '仅调整图中红笔/红框标示区域并在成图中完全去除红线');
  }

  // 2) Weave selected director chips that aren't already in draft
  const selectedOpts = getSelectedDirectorOptions(directorState);
  for (const opt of selectedOpts) {
    if (pieces.length >= 2) break;
    if (opt.groupId === 'lighting' && !hasLighting) {
      pieces.push(isEn ? opt.promptEn.split(',')[0] : opt.promptZh.split('，')[0]);
    } else if (opt.groupId === 'frame' && !/(1:1|3:4|16:9|9:16|白底|微距|主图|详情页)/i.test(raw)) {
      pieces.push(isEn ? opt.promptEn.split(',')[0] : opt.promptZh.split('，')[0]);
    } else if (opt.groupId === 'custom' && !raw.includes(opt.label)) {
      pieces.push(isEn ? opt.promptEn : opt.promptZh);
    }
  }

  // 3) Context-aware lighting & atmosphere
  if (!hasLighting && pieces.length < 2) {
    if (/(白底|纯白|抠图|white background|cutout)/i.test(lower)) {
      pieces.push(isEn
        ? 'pure seamless white studio backdrop with soft even softbox lighting'
        : '干净纯白无缝影棚背景，专业柔光箱均匀布光');
    } else if (/(木|桌|咖啡|室|客厅|书房|实景|wood|desk|cafe|room|table)/i.test(lower)) {
      pieces.push(isEn
        ? 'soft directional natural window daylight with shallow depth of field'
        : '侧向柔和自然窗光，浅景深商业实景层次');
    } else if (/(暗|黑|高级|金属|酷|舞台|dark|moody|luxury|metal|stage)/i.test(lower)) {
      pieces.push(isEn
        ? 'moody low-key lighting with crisp side rim light sculpting surface texture'
        : '暗调高级影调配合精准侧轮廓光，干净控反光凸显材质纹理');
    } else {
      pieces.push(isEn
        ? 'professional commercial studio softbox lighting with clean highlight roll-off'
        : '专业商业柔光箱主光与柔和轮廓补光，还原真实材质纹理');
    }
  }

  // 4) Product consistency / identity lock (especially valuable with reference images)
  if (!hasGuard) {
    if (hasSubjectRole || hasImages) {
      pieces.push(isEn
        ? 'strictly preserve the reference product silhouette, proportions, part details and logo markings unchanged'
        : '严格保持参考图产品原有外形轮廓、比例、零部件结构与Logo文字不变');
    } else if (/(改色|换色|颜色|color|recolor)/i.test(lower)) {
      pieces.push(isEn
        ? 'recolor only the target finish while keeping exact geometry and markings intact'
        : '仅调整指定表面配色与漆面质感，严格保持原结构与文字清晰不变');
    }
  }

  // 5) Grounded contact shadow & realism finish
  if (!hasShadow) {
    pieces.push(isEn ? 'natural physical contact shadows' : '真实接地接触阴影');
  }
  if (!hasStyle && pieces.length < 4) {
    pieces.push(isEn ? 'authentic commercial photography realism without plastic AI gloss' : '真实相机实拍质感，去AI塑料感');
  }

  if (!pieces.length) {
    return { suffix: '', source: 'local' };
  }
  const joined = pieces.slice(0, 4).join(isEn ? ', ' : '，');
  return {
    suffix: sanitizeContinuationSuffix(raw, joined, isEn),
    source: 'local'
  };
}

/**
 * Real-time inline continuation via DeepSeek (fast chat model) with automatic local fallback.
 */
export async function completePromptRealtime({
  draft = '',
  attachments = [],
  directorState = null,
  settings = null,
  manualTab = false
} = {}) {
  const raw = String(draft || '');
  const hasContext = (attachments || []).some((a) => a && a.kind !== 'document') || countDirectorSelections(directorState) > 0;
  if (!shouldTriggerRealtimeAutocomplete(raw, { hasContext, manualTab })) {
    return { suffix: '', source: 'none' };
  }
  const cfg = settings || (await loadOptimizerSettings());
  const isEn = isDraftMostlyEnglish(raw);

  // Pure AI only — never inject hardcoded canned templates!
  if (!cfg.apiKey || !cfg.apiKey.trim()) {
    return { suffix: '', source: 'none', needsApiKey: true };
  }

  const roleLines = getImageRoleLines(attachments, 'zh');
  const imageCount = (attachments || []).filter((a) => a && a.kind !== 'document').length;
  const directorOptions = getSelectedDirectorOptions(directorState);
  const fastModel = /reasoner/i.test(cfg.model || '') ? DEFAULT_OPTIMIZER_SETTINGS.model : (cfg.model || DEFAULT_OPTIMIZER_SETTINGS.model);

  const systemPrompt = [
    '你是 AI 生图输入框的「实时智能续写补全」助手。',
    '规则：',
    '1. 准确理解用户前半句真正想画的题材（萌宠动物、人物、风景插画、概念海报，或带参考图的产品摄影），只输出紧接在末尾的自然续写后缀，绝对不要重复用户已写的任何字词！',
    '2. 严禁套用与题材不搭的死板套话（如画猫、画风景时严禁出现“电商柔光箱/保留Logo”等词）；顺着用户的题材自然补齐神态细节、环境氛围、契合的光影质感与构图景深。',
    '3. 仅当存在参考图或已选导演参数时，才融入相应的保形约束或导演参数。',
    '4. 禁用“8k, masterpiece, best quality”；不要输出引号、换行或任何解释。中文输出 24–68 字后缀；英文输出 16–38 词后缀。'
  ].join('\n');

  const contextLines = [];
  if (imageCount > 0) {
    contextLines.push(roleLines.length ? `参考图分工：${roleLines.join('；')}` : `已附带 ${imageCount} 张参考图`);
  }
  if (directorOptions.length) contextLines.push(`已选导演参数：${directorOptions.map((o) => o.label).join('、')}`);
  contextLines.push(`用户已输入内容（直接从末尾顺畅续写，不要重复前文）：\n${raw}`);

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'studioOptimizePrompt',
      payload: {
        endpoint: normalizeStudioEndpointUrl(cfg.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint),
        model: fastModel,
        apiKey: cfg.apiKey.trim(),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextLines.join('\n') }
        ],
        jsonMode: false,
        temperature: 0.45,
        maxTokens: 160,
        timeoutMs: 12000
      }
    });
    if (response?.success && typeof response.content === 'string') {
      const suffix = sanitizeContinuationSuffix(raw, response.content, isEn);
      if (suffix) {
        return { suffix, source: 'ai', model: response.model || fastModel };
      }
    }
    return { suffix: '', source: 'none', apiError: response?.error || '' };
  } catch (err) {
    return { suffix: '', source: 'none', apiError: err?.message || '' };
  }
}

function sanitizeOptimizedFullPrompt(rawOutput) {
  let text = String(rawOutput || '').replace(/\r\n/g, '\n').trim();
  if (!text) return '';
  const fenced = /```(?:text|markdown|prompt)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) {
    text = fenced[1].trim();
  }
  // If model returned JSON {"prompt": "..."} accidentally, unwrap it cleanly
  if (text.startsWith('{') && text.endsWith('}')) {
    const parsed = parseJsonFromLlmOutput(text);
    if (typeof parsed?.prompt === 'string' && parsed.prompt.trim()) {
      text = parsed.prompt.trim();
    }
  }
  text = text
    .replace(/^(?:优化后提示词|优化提示词|生图提示词|完整提示词|Optimized Prompt|Prompt)[:：]\s*/i, '')
    .replace(/^["'“”「」]+|["'“”「」]+$/g, '')
    .replace(/\n{2,}/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  return text;
}

/**
 * Offline natural single-paragraph prompt preview when no AI API key is configured yet.
 */
export function compileNaturalPromptLocally({
  draft = '',
  attachments = [],
  directorState = null,
  outputLang = 'auto'
} = {}) {
  const raw = String(draft || '').trim();
  const hasContext = (attachments || []).some((a) => a && a.kind !== 'document') || countDirectorSelections(directorState) > 0;
  if (!shouldTriggerRealtimeAutocomplete(raw, { hasContext })) {
    return { fullPrompt: '', mode: 'rewrite', source: 'local', needsApiKey: true };
  }
  const isEn = outputLang === 'en' || (outputLang !== 'zh' && isDraftMostlyEnglish(raw));
  const roleLines = getImageRoleLines(attachments, isEn ? 'en' : 'zh');
  const cont = completePromptLocally({ draft: raw, attachments, directorState, outputLang: isEn ? 'en' : 'zh' });

  const segments = [];
  if (roleLines.length) {
    segments.push(roleLines.join(isEn ? '; ' : '；'));
  }
  const coreWithTail = cont.suffix ? `${raw.replace(/[。.;；]+$/, '')}${cont.suffix}` : raw;
  segments.push(coreWithTail);
  const fullPrompt = segments.join(isEn ? '. ' : '。').replace(/。。+/g, '。').trim();
  if (!fullPrompt || fullPrompt === raw) {
    return { fullPrompt: '', mode: 'rewrite', source: 'local', needsApiKey: true };
  }
  return {
    fullPrompt: /[。.!！]$/.test(fullPrompt) ? fullPrompt : `${fullPrompt}${isEn ? '.' : '。'}`,
    mode: 'rewrite',
    source: 'local',
    needsApiKey: true
  };
}

/**
 * Real-time Whole-Prompt AI Optimization powered by Gemini Flash / OpenAI-compatible LLM.
 * Strictly uses real model intelligence — NEVER returns hardcoded canned templates!
 */
export async function optimizePromptRealtime({
  draft = '',
  attachments = [],
  directorState = null,
  settings = null,
  manualTab = false
} = {}) {
  const raw = String(draft || '');
  const hasContext = (attachments || []).some((a) => a && a.kind !== 'document') || countDirectorSelections(directorState) > 0;
  if (!shouldTriggerRealtimeAutocomplete(raw, { hasContext, manualTab })) {
    return { fullPrompt: '', mode: 'rewrite', source: 'none' };
  }
  const cfg = settings || (await loadOptimizerSettings());

  if (!manualTab && raw.trim().length >= 165) {
    return { fullPrompt: '', mode: 'rewrite', source: 'none' };
  }

  // Strictly real AI only — if no API Key is configured, never output rigid hardcoded text!
  if (!cfg.apiKey || !cfg.apiKey.trim()) {
    return { fullPrompt: '', mode: 'rewrite', source: 'none', needsApiKey: true };
  }

  const roleLines = getImageRoleLines(attachments, 'zh');
  const imageCount = (attachments || []).filter((a) => a && a.kind !== 'document').length;
  const directorOptions = getSelectedDirectorOptions(directorState);
  const fastModel = /reasoner/i.test(cfg.model || '') ? DEFAULT_OPTIMIZER_SETTINGS.model : (cfg.model || DEFAULT_OPTIMIZER_SETTINGS.model);

  const systemPrompt = [
    '你是顶级 AI 视觉创作「实时提示词优化」引擎（适配 ChatGPT gpt-image 与 Google Gemini 生图）。',
    '任务：深入理解用户输入的简短生图想法，将其扩展优化为一条【画面感极强、细节贴切、可直接发送出图】的完整提示词。',
    '核心铁律：',
    '1. 只输出优化后的最终提示词正文（单段流畅自然语言），严禁输出引号、标题、前缀（如“优化后：”）、代码块或任何解释！',
    '2. 必须 100% 契合用户想画的具体对象与情境：',
    '   - 若用户画动物萌宠、人物、风景、插画、动漫、海报或创意场景（如“画小猫”），请围绕该主体的生动姿态神情、毛发/肌理细节、契合氛围的场景道具、自然光线色温与镜头景深展开，绝对禁止硬套“电商柔光箱/保留Logo文字/产品主体锁定”等无关商业套话！',
    '   - 仅当已上传参考图或用户明确要求拍产品/改图时，才融入参考图角色分工（如图1保形不变、红笔区域局部修改并在成图中去除红线）与商业摄影布光约束。',
    '3. 若用户勾选了导演参数，将其自然融入画面描述中。',
    '4. 严禁堆砌“8k, masterpiece, best quality”等旧式咒语词。语言与用户输入保持一致（中文 65–155 字，英文 40–95 词）。'
  ].join('\n');

  const userLines = [];
  if (imageCount > 0) {
    userLines.push(`附带参考图：${imageCount} 张${roleLines.length ? `（${roleLines.join('；')}）` : '（请结合图1特征合理展开）'}`);
  }
  if (directorOptions.length) {
    userLines.push(`启用导演参数：${directorOptions.map((o) => `${o.label}（${o.promptZh}）`).join('；')}`);
  }
  userLines.push(`用户输入内容：\n${raw.trim()}`);

  const startedAt = Date.now();
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'studioOptimizePrompt',
      payload: {
        endpoint: normalizeStudioEndpointUrl(cfg.endpoint || DEFAULT_OPTIMIZER_SETTINGS.endpoint),
        model: fastModel,
        apiKey: cfg.apiKey.trim(),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userLines.join('\n') }
        ],
        jsonMode: false,
        temperature: 0.5,
        maxTokens: 320,
        timeoutMs: 14000
      }
    });
    if (response?.success && typeof response.content === 'string') {
      const fullPrompt = sanitizeOptimizedFullPrompt(response.content);
      if (fullPrompt && fullPrompt !== raw.trim()) {
        return {
          fullPrompt,
          mode: 'rewrite',
          source: 'ai',
          model: response.model || fastModel,
          keySource: cfg.keySource || 'studio',
          providerLabel: cfg.providerLabel || '',
          latencyMs: Date.now() - startedAt
        };
      }
    }
    return {
      fullPrompt: '',
      mode: 'rewrite',
      source: 'none',
      apiError: response?.error || 'AI 返回内容为空'
    };
  } catch (err) {
    return {
      fullPrompt: '',
      mode: 'rewrite',
      source: 'none',
      apiError: err?.message || 'AI 请求异常'
    };
  }
}
