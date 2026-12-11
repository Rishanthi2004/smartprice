import { BadRequestException } from '@nestjs/common';
import { IsString, Matches } from 'class-validator';

export class IstDateRangeDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'from_date is required in YYYY-MM-DD format',
  })
  from_date!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'to_date is required in YYYY-MM-DD format',
  })
  to_date!: string;
}

function parseIstBoundaryDate(
  dateStr: string,
  endOfDay: boolean,
  errorCode: string,
  label: string,
): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  const parsed = new Date(
    `${dateStr}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`,
  );
  if (
    Number.isNaN(parsed.getTime()) ||
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    throw new BadRequestException({
      error_code: errorCode,
      message: `${label} must be a valid calendar date (YYYY-MM-DD)`,
    });
  }
  return parsed;
}

export function parseIstDateRange(
  fromDateStr: string,
  toDateStr: string,
): { fromDate: Date; toDate: Date } {
  const fromDate = parseIstBoundaryDate(
    fromDateStr,
    false,
    'INVALID_FROM_DATE',
    'from_date',
  );
  const toDate = parseIstBoundaryDate(
    toDateStr,
    true,
    'INVALID_TO_DATE',
    'to_date',
  );

  if (toDate.getTime() < fromDate.getTime()) {
    throw new BadRequestException({
      error_code: 'INVALID_DATE_RANGE',
      message: 'To date must be on or after From date',
    });
  }

  return { fromDate, toDate };
}
