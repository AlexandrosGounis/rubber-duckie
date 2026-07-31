import type { IntegrationId } from '../../../../shared/integrations'

interface BrandIconProps {
  size?: number
}

/**
 * Brand marks for task-planner integrations, drawn as compact inline SVGs
 * in each brand's primary color so the Settings list and issue picker read
 * at a glance.
 */

export function AsanaIcon({ size = 20 }: BrandIconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="7" r="4.1" fill="#F06A6A" />
      <circle cx="5.7" cy="16.6" r="4.1" fill="#F06A6A" />
      <circle cx="18.3" cy="16.6" r="4.1" fill="#F06A6A" />
    </svg>
  )
}

export function GitHubIcon({ size = 20 }: BrandIconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        fill="#E6EDF3"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
      />
    </svg>
  )
}

export function JiraIcon({ size = 20 }: BrandIconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fill="#2684FF"
        d="M11.97 2 4.96 9.01a1.4 1.4 0 0 0 0 1.98l3.02 3.02 3.99-3.99a1.4 1.4 0 0 0 0-1.98L11.97 2Z"
      />
      <path
        fill="#4C9AFF"
        d="M12.03 9.99 8.04 13.98l3.93 3.93 7.07-7.07-3.06-3.06-3.95 2.21Z"
        opacity="0.4"
      />
      <path
        fill="#2684FF"
        d="m12.03 9.99 3.99 3.99a1.4 1.4 0 0 1 0 1.98L12.03 22l-3.02-3.02a1.4 1.4 0 0 1 0-1.98l3.02-7.01Z"
        opacity="0.75"
      />
    </svg>
  )
}

export function LinearIcon({ size = 20 }: BrandIconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fill="#5E6AD2"
        d="M2.6 13.9 10.1 21.4c-3.8-.8-6.7-3.7-7.5-7.5ZM2.3 10.8 13.2 21.7c1-.2 2-.5 2.9-1L3.3 7.9c-.5.9-.8 1.9-1 2.9ZM4.4 6.1l13.5 13.5c.7-.5 1.4-1.2 1.9-1.9L6.3 4.2c-.7.5-1.4 1.2-1.9 1.9ZM8 3.3 20.7 16a9.8 9.8 0 0 0-2.9-12.7A9.8 9.8 0 0 0 8 3.3Z"
      />
    </svg>
  )
}

export function TrelloIcon({ size = 20 }: BrandIconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="4" fill="#0079BF" />
      <rect x="5.2" y="5.2" width="5.6" height="13" rx="1.6" fill="white" />
      <rect x="13.2" y="5.2" width="5.6" height="8" rx="1.6" fill="white" />
    </svg>
  )
}

export function UserIcon({
  size = 20,
  color = 'currentColor'
}: BrandIconProps & { color?: string }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fill={color}
        d="M12 12a4.75 4.75 0 1 0 0-9.5 4.75 4.75 0 0 0 0 9.5ZM12 14.25c-4.83 0-8.75 2.43-8.75 5.43 0 1.02.86 1.82 1.9 1.82h13.7c1.04 0 1.9-.8 1.9-1.82 0-3-3.92-5.43-8.75-5.43Z"
      />
    </svg>
  )
}

export function BrandIcon({
  id,
  size = 20
}: {
  id: IntegrationId
  size?: number
}): React.JSX.Element {
  switch (id) {
    case 'asana':
      return <AsanaIcon size={size} />
    case 'github':
      return <GitHubIcon size={size} />
    case 'jira':
      return <JiraIcon size={size} />
    case 'linear':
      return <LinearIcon size={size} />
    case 'trello':
      return <TrelloIcon size={size} />
  }
}
