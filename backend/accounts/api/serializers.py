from django.contrib.auth import authenticate, get_user_model
from rest_framework import serializers

User = get_user_model()

# One message for every failure, so the API does not reveal which emails exist.
INVALID_CREDENTIALS = "Invalid email or password."


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "full_name")
        read_only_fields = fields


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(
        max_length=128, trim_whitespace=False, write_only=True
    )

    def validate(self, attrs):
        credentials = {"email": attrs["email"].strip().lower()}
        credentials["password"] = attrs["password"]
        user = authenticate(self.context.get("request"), **credentials)
        if user is None:
            raise serializers.ValidationError(INVALID_CREDENTIALS)
        attrs["user"] = user
        return attrs
