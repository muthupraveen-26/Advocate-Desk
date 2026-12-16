export class CreateCourtCategoryDto {
  name: string;
  nameTA?: string;
  sortOrder?: number;
}

export class UpdateCourtCategoryDto {
  name?: string;
  nameTA?: string;
  sortOrder?: number;
  isActive?: boolean;
}
