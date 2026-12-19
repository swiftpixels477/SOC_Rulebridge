import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import {
  FlexRender,
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type PaginationState,
  type Row,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ruleLabel, type Rule } from '../api/scans';
import { DeployChip, KindChip, SeverityChip, StatusChip } from './Chips';
import { ChevronDownIcon } from './icons';
import { RulePanel } from './RulePanel';

// Only the table behaviour this page uses is registered; the rest is left out of the bundle.
const features = tableFeatures({
  columnFilteringFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, text: sortFn_text },
});

type Features = typeof features;

type SortState = false | 'asc' | 'desc';
interface SortableColumn {
  getIsSorted(): SortState;
  toggleSorting(desc?: boolean): void;
}

function target(rule: Rule): string {
  const { host, port, protocol } = rule.finding;
  return `${host}${port ? ':' + port : ''} · ${protocol.toUpperCase()}`;
}

// A header button that sorts the column; the cell announces the order to screen readers.
function sortHeader(label: string) {
  return function SortHeader({ column }: { column: SortableColumn }) {
    const sorted = column.getIsSorted();
    return (
      <TableSortLabel
        active={sorted !== false}
        direction={sorted === 'desc' ? 'desc' : 'asc'}
        onClick={() => column.toggleSorting(sorted === 'asc')}
      >
        {label}
      </TableSortLabel>
    );
  };
}

const COLUMN_LABELS: Record<string, string> = {
  sid: 'SID',
  kind: 'Kind',
  finding: 'Finding',
  target: 'Target',
  state: 'State',
};

const columnHelper = createColumnHelper<Features, Rule>();

const columns = columnHelper.columns([
  columnHelper.display({
    id: 'select',
    header: ({ table }) => (
      <Checkbox
        size='small'
        checked={table.getIsAllPageRowsSelected()}
        indeterminate={table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()}
        onChange={(event) => table.toggleAllPageRowsSelected(event.target.checked)}
        slotProps={{ input: { 'aria-label': 'Select all rules on this page' } }}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        size='small'
        checked={row.getIsSelected()}
        onChange={(event) => row.toggleSelected(event.target.checked)}
        slotProps={{ input: { 'aria-label': `Select ${ruleLabel(row.original)}` } }}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  }),
  columnHelper.accessor((rule) => rule.anchor_sid ?? 0, {
    id: 'sid',
    header: sortHeader('SID'),
    sortFn: 'basic',
    cell: ({ row }) => (
      <Box component='span' sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {row.original.anchor_sid ?? '—'}
      </Box>
    ),
  }),
  columnHelper.accessor((rule) => rule.kind, {
    id: 'kind',
    header: sortHeader('Kind'),
    sortFn: 'text',
    cell: ({ row }) => <KindChip kind={row.original.kind} />,
  }),
  columnHelper.accessor((rule) => rule.finding.title, {
    id: 'finding',
    header: sortHeader('Finding'),
    sortFn: 'text',
    filterFn: 'includesString',
    cell: ({ row }) => {
      const rule = row.original;
      return (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SeverityChip severity={rule.finding.severity} />
            <Typography
              sx={{
                fontWeight: 600,
                ...(rule.status === 'duplicate' && {
                  textDecoration: 'line-through',
                  color: 'text.secondary',
                }),
              }}
            >
              {rule.finding.title}
            </Typography>
          </Box>
          <Typography variant='body2' color='text.secondary'>
            {rule.scan_filename} · <Link to={`/scans/${rule.scan_id}`}>Open scan</Link>
          </Typography>
        </>
      );
    },
  }),
  columnHelper.accessor((rule) => target(rule), {
    id: 'target',
    header: sortHeader('Target'),
    sortFn: 'text',
    cell: ({ row }) => (
      <Box component='span' sx={{ whiteSpace: 'nowrap' }}>
        {target(row.original)}
      </Box>
    ),
  }),
  columnHelper.accessor((rule) => rule.status, {
    id: 'state',
    header: sortHeader('State'),
    sortFn: 'text',
    cell: ({ row }) => (
      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
        <StatusChip status={row.original.status} />
        {row.original.status !== 'duplicate' && row.original.kind === 'suricata' && (
          <DeployChip status={row.original.deploy_status} />
        )}
      </Box>
    ),
  }),
]);

function RuleRows({
  row,
  span,
  onChanged,
}: {
  row: Row<Features, Rule>;
  span: number;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rule = row.original;
  const name = ruleLabel(rule);
  return (
    <>
      <TableRow hover selected={row.getIsSelected()}>
        <TableCell padding='checkbox'>
          <IconButton
            size='small'
            aria-label={`${open ? 'Hide' : 'Show'} ${name}`}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            sx={{
              ...{ '@media (pointer: coarse)': { minHeight: 44, minWidth: 44 } },
              '& svg': { width: 18, height: 18, transform: open ? 'rotate(180deg)' : 'none' },
            }}
          >
            <ChevronDownIcon />
          </IconButton>
        </TableCell>
        {row.getVisibleCells().map((cell) => (
          <TableCell key={cell.id} padding={cell.column.id === 'select' ? 'checkbox' : 'normal'}>
            <FlexRender cell={cell} />
          </TableCell>
        ))}
      </TableRow>
      <TableRow>
        <TableCell colSpan={span} sx={{ py: 0, borderBottom: open ? undefined : 'none' }}>
          <Collapse in={open} unmountOnExit>
            <Box sx={{ py: 2 }}>
              <RulePanel rule={rule} onChanged={onChanged} />
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}

interface RulesTableProps {
  rules: Rule[];
  /** How many rules, across the whole filter, still wait for review. */
  waitingTotal: number;
  shipping: boolean;
  /** Ships the given rule ids, or every waiting rule when null. */
  onShip: (ids: number[] | null) => Promise<unknown>;
  onChanged: () => void;
}

export function RulesTable({ rules, waitingTotal, shipping, onShip, onChanged }: RulesTableProps) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const table = useTable({
    features,
    data: rules,
    columns,
    getRowId: (rule) => String(rule.id),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: setPagination,
    state: { sorting, columnFilters, columnVisibility, rowSelection, pagination },
  });

  const shipSelected = (ids: number[]) =>
    onShip(ids).then(
      () => setRowSelection({}),
      () => undefined,
    );

  const selected = table.getFilteredSelectedRowModel().rows.map((row) => row.original);
  const waiting = selected.filter((rule) => rule.status === 'draft');
  const visibleRows = table.getFilteredRowModel().rows.length;
  const span = table.getVisibleLeafColumns().length + 1;
  const filter = table.getColumn('finding');

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', p: 2 }}>
        <TextField
          size='small'
          placeholder='Filter findings...'
          value={(filter?.getFilterValue() as string | undefined) ?? ''}
          onChange={(event) => filter?.setFilterValue(event.target.value)}
          sx={{ width: { xs: '100%', sm: 320 } }}
          slotProps={{ htmlInput: { 'aria-label': 'Filter findings' } }}
        />
        <Box sx={{ flex: 1 }} />
        {selected.length > 0 && (
          <Typography variant='body2' color='text.secondary'>
            {selected.length} of {visibleRows} selected
          </Typography>
        )}
        <Button
          variant='outlined'
          disabled={waiting.length === 0 || shipping}
          onClick={() => void shipSelected(waiting.map((rule) => rule.id))}
        >
          {shipping ? 'Working...' : `Approve selected (${waiting.length})`}
        </Button>
        <Button
          variant='contained'
          color='primary'
          disabled={waitingTotal === 0 || shipping}
          onClick={() => void onShip(null).catch(() => undefined)}
        >
          {`Approve all (${waitingTotal})`}
        </Button>
        <Button
          variant='outlined'
          aria-haspopup='menu'
          aria-expanded={Boolean(menuAnchor)}
          onClick={(event) => setMenuAnchor(event.currentTarget)}
        >
          Columns
        </Button>
        <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
          {table
            .getAllColumns()
            .filter((column) => column.getCanHide())
            .map((column) => (
              <MenuItem
                key={column.id}
                role='menuitemcheckbox'
                aria-checked={column.getIsVisible()}
                onClick={() => column.toggleVisibility(!column.getIsVisible())}
              >
                <Checkbox
                  size='small'
                  checked={column.getIsVisible()}
                  tabIndex={-1}
                  disableRipple
                  slotProps={{ input: { 'aria-hidden': true, tabIndex: -1 } }}
                />
                {COLUMN_LABELS[column.id] ?? column.id}
              </MenuItem>
            ))}
        </Menu>
      </Box>
      <TableContainer>
        <Table>
          <TableHead>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                <TableCell padding='checkbox'>
                  <Box component='span' sx={{ position: 'absolute', left: -9999 }}>
                    Details
                  </Box>
                </TableCell>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableCell
                      key={header.id}
                      padding={header.column.id === 'select' ? 'checkbox' : 'normal'}
                      aria-sort={
                        sorted === 'asc'
                          ? 'ascending'
                          : sorted === 'desc'
                            ? 'descending'
                            : undefined
                      }
                    >
                      {header.isPlaceholder ? null : <FlexRender header={header} />}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableHead>
          <TableBody>
            {table.getRowModel().rows.length > 0 ? (
              table
                .getRowModel()
                .rows.map((row) => (
                  <RuleRows key={row.id} row={row} span={span} onChanged={onChanged} />
                ))
            ) : (
              <TableRow>
                <TableCell colSpan={span} sx={{ py: 4, textAlign: 'center' }}>
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination
        component='div'
        count={visibleRows}
        page={pagination.pageIndex}
        rowsPerPage={pagination.pageSize}
        rowsPerPageOptions={[10, 25, 50]}
        onPageChange={(_event, page) => table.setPageIndex(page)}
        onRowsPerPageChange={(event) => table.setPageSize(Number(event.target.value))}
      />
    </>
  );
}
