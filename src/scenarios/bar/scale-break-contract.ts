export interface ScaleBreakVariantContract {
  variantId: string;
  contract: 'bar-scale-break-decision-and-menu';
  status: 'SOURCE_SUPPORTED' | 'ORACLE_REQUIRED';
  basis: string;
}

export const SCALE_BREAK_VARIANT_CONTRACTS: readonly ScaleBreakVariantContract[] = [
  { variantId: 'SLIDER_SCALE_BREAK_CHART_TYPE=bar', contract: 'bar-scale-break-decision-and-menu', status: 'SOURCE_SUPPORTED', basis: 'bar controller source path' },
  { variantId: 'default', contract: 'bar-scale-break-decision-and-menu', status: 'SOURCE_SUPPORTED', basis: 'default selects bar controller source path' },
  { variantId: 'SLIDER_SCALE_BREAK_CHART_TYPE=groupedBar', contract: 'bar-scale-break-decision-and-menu', status: 'SOURCE_SUPPORTED', basis: 'groupedBar uses bar controller source path' },
  {
    variantId: 'SLIDER_SCALE_BREAK_CHART_TYPE=line',
    contract: 'bar-scale-break-decision-and-menu',
    status: 'ORACLE_REQUIRED',
    basis: 'общий model storage не доказывает line decision/controller или UI-menu contract'
  }
];
