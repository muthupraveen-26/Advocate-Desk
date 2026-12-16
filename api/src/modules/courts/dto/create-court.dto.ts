export class CreateCourtDto {
  categoryId: string;
  name: string;
  location?: string;
  district?: string;
  state?: string;
}

export class UpdateCourtDto {
  categoryId?: string;
  name?: string;
  location?: string;
  district?: string;
  state?: string;
  isActive?: boolean;
}
