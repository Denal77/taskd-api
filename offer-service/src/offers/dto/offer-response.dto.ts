// Décorateur Swagger.
import { ApiProperty } from '@nestjs/swagger';
import {
  OFFER_STATUSES,
  type Offer,
  type OfferPage,
  type OfferStatus,
} from '../offer.types.js';

// Le budget, regroupé comme à l'entrée.
export class BudgetResponseDto {
  @ApiProperty({ example: 'XOF' }) currency!: string;
  @ApiProperty({ example: 100000 }) min!: number;
  @ApiProperty({ example: 500000 }) max!: number;
}

// Une offre (carte de US-15 et détail).
export class OfferResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Refonte du site vitrine' }) name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ type: BudgetResponseDto }) budget!: BudgetResponseDto;
  @ApiProperty({ enum: OFFER_STATUSES }) status!: OfferStatus;
  @ApiProperty({ example: 0 }) taskCount!: number;
  @ApiProperty({ example: 0 }) applicationCount!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  nearestDeadline!: Date | null;
  @ApiProperty({ type: String, isArray: true }) skills!: string[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

// Une page de « Mes offres ».
export class OfferPageResponseDto {
  @ApiProperty({ type: OfferResponseDto, isArray: true })
  items!: OfferResponseDto[];
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 5 }) pageSize!: number;
  @ApiProperty({ example: 12 }) total!: number;
  // false : le bouton « Voir plus » disparaît (US-15).
  @ApiProperty({ example: true }) hasMore!: boolean;
}

// Convertit une offre métier en réponse publique, champ par champ.
export function toOfferResponse(offer: Offer): OfferResponseDto {
  return {
    id: offer.id,
    name: offer.name,
    description: offer.description,
    budget: {
      currency: offer.currency,
      min: offer.minBudget,
      max: offer.maxBudget,
    },
    status: offer.status,
    taskCount: offer.taskCount,
    applicationCount: offer.applicationCount,
    nearestDeadline: offer.nearestDeadline,
    skills: offer.skills,
    createdAt: offer.createdAt,
    updatedAt: offer.updatedAt,
  };
}

// Convertit une page.
export function toOfferPageResponse(page: OfferPage): OfferPageResponseDto {
  return {
    items: page.items.map(toOfferResponse),
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    hasMore: page.hasMore,
  };
}
