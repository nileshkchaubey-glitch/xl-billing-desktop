import { useState, type ComponentProps } from 'react';
import { InvoiceDetail } from './InvoiceDetail';
import { InvoiceEditor } from '../invoice-entry/InvoiceEditor';
import { party } from '../invoice-entry/InvoiceEditor.fixtures';

// Exercise the Detail callback and the actual shared editor without App bootstrap.
// App integration separately tests navigation, draft isolation and parent refresh.
export function InvoiceDetailEditorFixture(
  props: ComponentProps<typeof InvoiceDetail>,
) {
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState(props.items);
  if (!editing)
    return <InvoiceDetail {...props} onEdit={() => setEditing(true)} />;
  return (
    <InvoiceEditor
      api={props.api}
      parties={[
        { ...party, id: props.invoice.partyId, name: props.invoice.partyName },
      ]}
      items={items}
      initialDraft={null}
      editingInvoice={props.invoice}
      onParty={() => undefined}
      onItem={(item) => {
        setItems((current) => [...current, item]);
        props.onItem?.(item);
      }}
      onDirty={() => undefined}
      onBusy={props.onBusy ?? (() => undefined)}
      onSaved={(invoice) => {
        props.onChanged(invoice);
        setEditing(false);
      }}
      onCancel={() => setEditing(false)}
    />
  );
}
