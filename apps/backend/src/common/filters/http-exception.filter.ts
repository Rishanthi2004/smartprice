import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import type { ApiErrorResponse } from '@smartprice/shared';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId =
      (request.headers['x-request-id'] as string | undefined) || randomUUID();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred';
    let details: ApiErrorResponse['details'] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const body = res as Record<string, unknown>;
        errorCode = (body.error_code as string) || HttpStatus[status] || errorCode;
        if (Array.isArray(body.message)) {
          message = 'Validation failed';
          details = body.message.map(String);
        } else if (typeof body.message === 'string') {
          message = body.message;
        }
      }
    }

    const payload: ApiErrorResponse = {
      error_code: errorCode,
      message,
      ...(details ? { details } : {}),
      request_id: requestId,
    };

    response.status(status).json(payload);
  }
}
