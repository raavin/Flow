import { lazy, Suspense, type ComponentProps } from 'react'
const Entry = lazy(() =>
  import('./money-entry-form').then((module) => ({ default: module.MoneyEntryForm })),
)
type Props = ComponentProps<typeof Entry>
/** Keep the table structure valid while an inline entry form loads. */
export function MoneyEntryForm(props: Props) {
  return (
    <Suspense
      fallback={
        props.layout === 'row' ? (
          <tr>
            <td colSpan={6}>
              <p role="status">Loading entry form…</p>
            </td>
          </tr>
        ) : (
          <p role="status">Loading entry form…</p>
        )
      }
    >
      <Entry {...props} />
    </Suspense>
  )
}
