// native-mate: progress@0.4.0 | hash:1ed3bce54bbf8fe0
export type ProgressVariant = 'linear' | 'circular'
export type ProgressSize = 'sm' | 'md' | 'lg'

export interface ProgressProps {
  value: number
  variant?: ProgressVariant
  size?: ProgressSize
  color?: string
  trackColor?: string
  showValue?: boolean
  label?: string
  indeterminate?: boolean
  animated?: boolean
  accessibilityLabel?: string
}
