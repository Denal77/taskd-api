import { Injectable } from '@nestjs/common';
import type {
  CreateOfferDto,
  ListOffersQuery,
  UpdateOfferDto,
} from './dto/offer-input.dto.js';
import { OfferNotFoundError } from './offer.errors.js';
import {
  OFFERS_PAGE_SIZE,
  type Offer,
  type OfferChanges,
  type OfferPage,
} from './offer.types.js';
import { OffersRepository } from './offers.repository.js';
import { FileStorage } from '../storage/file-storage.js';
import { SelectionExpiryService } from '../selections/selection-expiry.service.js';

// Les règles métier des offres. Il ne connaît ni HTTP ni SQL.
@Injectable()
export class OffersService {
  constructor(
    private readonly offers: OffersRepository,
    private readonly storage: FileStorage,
    private readonly expiry: SelectionExpiryService,
  ) {}

  // US-10 : créer une offre. Elle naît en brouillon (aucune tâche).
  async create(delegatorId: string, dto: CreateOfferDto): Promise<Offer> {
    const id = await this.offers.insert(delegatorId, {
      name: dto.name,
      description: dto.description,
      minBudget: dto.budget.min,
      maxBudget: dto.budget.max,
      currency: dto.budget.currency,
    });
    return this.get(delegatorId, id);
  }

  // US-15 : « Mes offres », 5 par page, la plus récente d'abord.
  async list(delegatorId: string, query: ListOffersQuery): Promise<OfferPage> {
    // Sélections sans réponse dans le délai : expirées avant de calculer les statuts (US-18).
    await this.expiry.expire({ delegatorId });
    const { items, total } = await this.offers.findPage(delegatorId, {
      search: query.search,
      status: query.status,
      limit: OFFERS_PAGE_SIZE,
      offset: (query.page - 1) * OFFERS_PAGE_SIZE,
    });
    return {
      items,
      page: query.page,
      pageSize: OFFERS_PAGE_SIZE,
      total,
      hasMore: query.page * OFFERS_PAGE_SIZE < total,
    };
  }

  // Détail d'une offre. Celle d'un autre délégueur répond 404, comme si elle n'existait pas.
  async get(delegatorId: string, offerId: string): Promise<Offer> {
    await this.expiry.expire({ delegatorId });
    const offer = await this.offers.findOwned(delegatorId, offerId);
    if (!offer) throw new OfferNotFoundError();
    return offer;
  }

  // Modifier le nom, la description ou le budget. [À VÉRIFIER] modification permise quel que soit le statut ?
  async update(
    delegatorId: string,
    offerId: string,
    dto: UpdateOfferDto,
  ): Promise<Offer> {
    const changes: OfferChanges = {
      name: dto.name,
      description: dto.description,
      minBudget: dto.budget?.min,
      maxBudget: dto.budget?.max,
      currency: dto.budget?.currency,
    };
    const updated = await this.offers.update(delegatorId, offerId, changes);
    if (!updated) throw new OfferNotFoundError();
    return this.get(delegatorId, offerId);
  }

  // Supprimer une offre : seulement en brouillon (décision 3A).
  async remove(delegatorId: string, offerId: string): Promise<void> {
    const paths = await this.offers.deleteDraft(delegatorId, offerId);
    // US-12 : les pièces jointes quittent aussi le stockage.
    await Promise.all(paths.map((path) => this.storage.remove(path)));
  }
}
