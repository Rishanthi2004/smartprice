import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email!: string;

  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;
}

export class RefreshTokenDto {
  @IsOptional()
  @IsString()
  refresh_token?: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(6, { message: 'Current password is required' })
  current_password!: string;

  @IsString()
  @MinLength(8, { message: 'New password must be at least 8 characters' })
  @MaxLength(128, { message: 'New password is too long' })
  new_password!: string;
}
