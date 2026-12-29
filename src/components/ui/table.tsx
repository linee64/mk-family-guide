import type { HTMLAttributes, TableHTMLAttributes } from "react";

export function Table({ className = "", ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="ui-table-wrap">
      <table className={`ui-table ${className}`.trim()} {...props} />
    </div>
  );
}

export function Th(props: HTMLAttributes<HTMLTableCellElement>) {
  return <th {...props} />;
}

export function Td(props: HTMLAttributes<HTMLTableCellElement>) {
  return <td {...props} />;
}
