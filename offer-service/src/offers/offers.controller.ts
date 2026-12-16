// Outils NestJS pour les routes
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
// Décorateurs Swagger
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionAuthGuard } from '../auth/session-auth.guard.js';
import {
  createOfferSchema,
  listOffersQuerySchema,
  updateOfferSchema,
  type CreateOfferDto,
  type ListOffersQuery,
  type UpdateOfferDto,
} from './dto/offer-input.dto.js';
import {
  OfferPageResponseDto,
  OfferResponseDto,
  toOfferPageResponse,
  toOfferResponse,
} from './dto/offer-response.dto.js';
import { OFFER_STATUSES } from './offer.types.js';
import { OffersService } from './offers.service.js';

// Les schémas Zod traduits pour Swagger (le formulaire « Try it out »)
const createOfferJsonSchema = z.toJSONSchema(createOfferSchema, {
  io: 'input',
  unrepresentable: 'any',
});
const updateOfferJsonSchema = z.toJSONSchema(updateOfferSchema, {
  io: 'input',
  unrepresentable: 'any',
});

@ApiTags('offers')
// Swagger envoie le cookie taskd_session avec chaque essai
@ApiCookieAuth(SESSION_COOKIE)
@ApiUnauthorizedResponse({ description: 'Not signed in' })
@ApiForbiddenResponse({ description: 'Signed in, but not a delegator' })
@ApiServiceUnavailableResponse({ description: 'identity-service unreachable' })
// /api/v1/me/offers : « mes » offres, celles du délégueur connecté
@Controller('me/offers')
// Vigile 1 : connecté ? Vigile 2 : délégueur ?
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles('delegator')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  // US-10 : créer une offre
  @Post()
  @ApiBody({ schema: createOfferJsonSchema as object })
  @ApiCreatedResponse({ type: OfferResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid fields' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createOfferSchema }) dto: CreateOfferDto,
  ): Promise<OfferResponseDto> {
    return toOfferResponse(await this.offers.create(user.id, dto));
  }

  // US-15 : lister « Mes offres »
  @Get()
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: OFFER_STATUSES })
  @ApiOkResponse({ type: OfferPageResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listOffersQuerySchema }) query: ListOffersQuery,
  ): Promise<OfferPageResponseDto> {
    return toOfferPageResponse(await this.offers.list(user.id, query));
  }

  // Détail d'une offre
  @Get(':id')
  @ApiOkResponse({ type: OfferResponseDto })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OfferResponseDto> {
    return toOfferResponse(await this.offers.get(user.id, id));
  }

  // Modifier une offre
  @Patch(':id')
  @ApiBody({ schema: updateOfferJsonSchema as object })
  @ApiOkResponse({ type: OfferResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid fields' })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateOfferSchema }) dto: UpdateOfferDto,
  ): Promise<OfferResponseDto> {
    return toOfferResponse(await this.offers.update(user.id, id, dto));
  }

  // Supprimer une offre en brouillon
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Offer deleted' })
  @ApiNotFoundResponse({ description: 'OFFER_NOT_FOUND' })
  @ApiConflictResponse({ description: 'OFFER_NOT_DRAFT' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.offers.remove(user.id, id);
  }
}
