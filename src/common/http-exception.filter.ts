import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as any;
      message = typeof body === 'string' ? body : body?.message || exception.message;
      code = status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : 'REQUEST_ERROR';
    } else if (exception?.code === '23505') {
      status = HttpStatus.CONFLICT;
      code = '23505';
      message = 'Resource already exists';
    } else if (exception?.message) {
      message = process.env.NODE_ENV === 'production' ? 'Internal server error' : exception.message;
    }

    if (status >= 500) {
      console.error('[NEST ERROR]', exception);
    }

    res.status(status).json({ error: { code, message } });
  }
}
