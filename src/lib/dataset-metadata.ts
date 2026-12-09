export const ARTIFICIAL_ANALYSIS_DATA_TERMS = 'https://artificialanalysiscdn.com/legal/ProDataPlatformTerms.pdf';

export function datasetMetadata(origin: string, license = `${origin}/about#data-use`) {
  return {
    includedInDataCatalog: {
      '@type': 'DataCatalog',
      '@id': `${origin}/#data-catalog`,
      name: 'AI Stats',
      url: `${origin}/`,
    },
    license,
  };
}
