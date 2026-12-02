import type { PAHService } from './PAHClient';

export const mockAnsibleService: jest.Mocked<PAHService> = {
  syncCollectionsByRepositories: jest.fn(),
};
