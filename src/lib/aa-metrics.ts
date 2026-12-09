export const AA_ADDITIONAL_METRICS = {
  aa_strategy_and_ops_index: { label: 'Strategy & Ops Index', unit: 'points', path: 'indexes/strategy-and-ops', description: 'Measures business knowledge and performance on strategy and operations tasks.' },
  aa_legal_index: { label: 'Legal Index', unit: 'points', path: 'indexes/legal', description: 'Measures legal knowledge, reasoning, and performance on legal workflows.' },
  aa_economics_index: { label: 'Economics Index', unit: 'points', path: 'indexes/economics', description: 'Measures economics knowledge, quantitative reasoning, and performance on economics tasks.' },
  aa_finance_and_accounting_index: { label: 'Finance & Accounting Index', unit: 'points', path: 'indexes/finance-and-accounting', description: 'Measures financial knowledge, reasoning, and performance on finance and accounting tasks.' },
  aa_engineering_index: { label: 'Engineering Index', unit: 'points', path: 'indexes/engineering', description: 'Measures engineering knowledge, scientific reasoning, and performance on technical tasks.' },
  aa_healthcare_and_medical_index: { label: 'Healthcare & Medical Index', unit: 'points', path: 'indexes/healthcare-and-medical', description: 'Measures clinical knowledge, reasoning over patient records, and performance on healthcare tasks.' },
  lcr: { label: 'AA-LCR', unit: 'fraction', path: 'evaluations/artificial-analysis-long-context-reasoning', description: 'Tests reasoning across long documents.' },
  terminalbench_hard: { label: 'Terminal-Bench Hard', unit: 'fraction', path: 'evaluations/terminalbench-hard', description: 'Tests whether agents can complete difficult tasks in a terminal.' },
  tau2: { label: '𝜏²-Bench Telecom', unit: 'fraction', path: 'evaluations/tau2-bench', description: 'Tests whether agents can resolve telecom support tasks by coordinating with a user.' },
  ifbench: { label: 'IFBench', unit: 'fraction', path: 'evaluations/ifbench', description: 'Tests whether models follow precise output instructions.' },
  aime_25: { label: 'AIME 2025', unit: 'fraction', path: 'evaluations/aime-2025', description: 'Tests mathematical reasoning on the 30 problems from the 2025 American Invitational Mathematics Examination.' },
} as const;

export type AaAdditionalMetricId = keyof typeof AA_ADDITIONAL_METRICS;
export type AaAdditionalMetrics = Partial<Record<AaAdditionalMetricId, number | null>>;

export const AA_ADDITIONAL_METRIC_IDS = Object.keys(AA_ADDITIONAL_METRICS) as AaAdditionalMetricId[];
export const isAaAdditionalMetric = (key: string): key is AaAdditionalMetricId => Object.hasOwn(AA_ADDITIONAL_METRICS, key);
export const aaEvaluationKey = (id: AaAdditionalMetricId): string => id.startsWith('aa_')
  ? 'artificial_analysis_' + id.slice(3) : id;
export const isAaAdditionalMetricValue = (id: AaAdditionalMetricId, value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 &&
  value <= (AA_ADDITIONAL_METRICS[id].unit === 'points' ? 100 : 1);

export const aaAdditionalMetricValues = (model: AaAdditionalMetrics) =>
  Object.fromEntries(AA_ADDITIONAL_METRIC_IDS.map(id => [id, model[id] ?? null]));

export const aaAdditionalMetricEntries = (model: AaAdditionalMetrics, unit: 'points' | 'fraction') =>
  AA_ADDITIONAL_METRIC_IDS.filter(id => AA_ADDITIONAL_METRICS[id].unit === unit)
    .map(id => [AA_ADDITIONAL_METRICS[id].label, model[id]] as const);
