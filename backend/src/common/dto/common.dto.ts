import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class PaginationQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 24;

  @IsOptional()
  @IsString()
  q?: string;
}

/** Repositionnement en masse (glisser-déposer dans l'admin) */
export class ReorderDto {
  @IsString({ each: true })
  ids!: string[];
}
