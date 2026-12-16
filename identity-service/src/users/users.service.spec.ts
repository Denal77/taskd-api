import { PasswordHasher } from './password-hasher.js';
import type { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';
import type { NewUser, User } from './user.types.js';

class FakeUsersRepository {
  saved: NewUser | undefined;

  async create(input: NewUser): Promise<User> {
    this.saved = input;
    return { id: 'id-1', createdAt: new Date(), roles: [input.role], ...input };
  }
}

const input = {
  lastName: 'Dosseh',
  firstName: 'David',
  profession: 'Graphiste',
  phoneNumber: '+2290197000000',
  email: 'david@example.com',
  password: 'Secret123',
  acceptCgu: true as const,
  role: 'delegator' as const,
};

describe('UsersService.register', () => {
  it('Given a plain password, When the user registers, Then the repository never receives the plain password', async () => {
    const repository = new FakeUsersRepository();
    const service = new UsersService(
      repository as unknown as UsersRepository,
      new PasswordHasher(),
    );

    await service.register(input);

    expect(JSON.stringify(repository.saved)).not.toContain('Secret123');
  });

  it('Given a plain password, When the user registers, Then the stored hash matches the password', async () => {
    const repository = new FakeUsersRepository();
    const hasher = new PasswordHasher();
    const service = new UsersService(
      repository as unknown as UsersRepository,
      hasher,
    );

    await service.register(input);

    expect(
      await hasher.verify(repository.saved!.passwordHash, 'Secret123'),
    ).toBe(true);
  });
});
