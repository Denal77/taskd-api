import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { catchError, type Observable, throwError } from 'rxjs';
import { FileTooLargeError } from './file.errors.js';

// Quand la réception (multer) refuse un fichier trop gros, Nest lève une erreur 413 générique.
// On la traduit en FILE_TOO_LARGE pour que le front affiche la limite (US-12).
@Injectable()
export class UploadErrorsInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(
        catchError((error: unknown) =>
          throwError(() =>
            error instanceof PayloadTooLargeException
              ? new FileTooLargeError()
              : error,
          ),
        ),
      );
  }
}
